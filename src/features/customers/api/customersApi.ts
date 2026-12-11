import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { env } from '@/lib/env';
import {
  formatLocalPhone,
  normalizePhoneNumber,
  normalizeStoredPhone,
  phoneToAuthEmail,
} from '@/lib/phoneAuth';
import { firebaseAuth, firestoreDb } from '@/services/firebase/app';
import {
  mapCustomer,
  mapOrder,
  type FirestoreOrderDoc,
  type FirestoreUserDoc,
} from '@/services/firebase/mappers';
import type { Order, User, UserAccountStatus } from '@/types/domain';

export interface CustomersQueryParams {
  status?: string;
  search?: string;
}

export async function fetchCustomers(params: CustomersQueryParams = {}): Promise<User[]> {
  const [usersSnap, ordersSnap] = await Promise.all([
    getDocs(query(collection(firestoreDb, 'users'), where('role', '==', 'customer'))),
    getDocs(query(collection(firestoreDb, 'orders'), orderBy('placedAt', 'desc'))),
  ]);

  const ordersByUser = new Map<string, { total: number; status: Order['status']; code: string }[]>();
  ordersSnap.docs.forEach((d) => {
    const o = d.data() as FirestoreOrderDoc;
    const list = ordersByUser.get(o.userId) ?? [];
    list.push({ total: o.total, status: o.status, code: o.code });
    ordersByUser.set(o.userId, list);
  });

  const mapped = usersSnap.docs
    .map((d) => ({ id: d.id, data: d.data() as FirestoreUserDoc }))
    .filter(({ data }) => !data.deletedAt)
    .sort((a, b) => (b.data.createdAt ?? '').localeCompare(a.data.createdAt ?? ''))
    .map(({ id, data }) => mapCustomer(id, data, ordersByUser.get(id) ?? []));

  return mapped.filter((customer) => {
    if (params.status && params.status !== 'all' && customer.status !== params.status) {
      return false;
    }
    const q = params.search?.trim().toLowerCase();
    if (q) {
      return (
        customer.name.toLowerCase().includes(q) ||
        customer.phone.toLowerCase().includes(q) ||
        customer.area.toLowerCase().includes(q) ||
        (customer.storeName?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });
}

export async function updateCustomerStatus(
  id: string,
  status: UserAccountStatus,
): Promise<User> {
  const ref = doc(firestoreDb, 'users', id);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('العميل غير موجود');

  await updateDoc(ref, {
    isActive: status === 'active',
    updatedAt: new Date().toISOString(),
  });

  const customers = await fetchCustomers({});
  const updated = customers.find((c) => c.id === id);
  if (!updated) throw new Error('العميل غير موجود');
  return updated;
}

export interface UpdateCustomerPayload {
  fullName: string;
  phone: string;
  area: string;
  storeName?: string | null;
  manualAddress?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  newPassword?: string;
}

export async function updateCustomer(id: string, payload: UpdateCustomerPayload): Promise<User> {
  const ref = doc(firestoreDb, 'users', id);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('العميل غير موجود');

  const current = snap.data() as FirestoreUserDoc;
  const storedPhone = payload.phone.trim()
    ? normalizeStoredPhone(payload.phone.trim())
    : formatLocalPhone(current.phone) || '';
  const nextAuthEmail = storedPhone ? phoneToAuthEmail(storedPhone) : null;
  const currentAuthEmail = (() => {
    try {
      return current.phone ? phoneToAuthEmail(current.phone) : null;
    } catch {
      return null;
    }
  })();
  const phoneChanged = Boolean(nextAuthEmail && nextAuthEmail !== currentAuthEmail);
  const cleanPassword = payload.newPassword?.trim() || '';

  if (cleanPassword || phoneChanged) {
    const baseUrl = env.r2UploadUrl.trim().replace(/\/+$/, '');
    const idToken = await firebaseAuth.currentUser?.getIdToken().catch(() => null);
    if (!baseUrl || !idToken) {
      throw new Error('تعذر الاتصال بخادم تحديث بيانات الدخول');
    }
    const res = await fetch(`${baseUrl}/admin/update-customer-auth`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        customerId: id,
        ...(cleanPassword ? { newPassword: cleanPassword } : {}),
        ...(phoneChanged ? { phone: normalizePhoneNumber(storedPhone) } : {}),
      }),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !json?.ok) {
      throw new Error(json?.error || 'تعذر تحديث رقم الدخول أو كلمة مرور العميل');
    }
  }

  const cleanStoreName =
    payload.storeName !== undefined ? payload.storeName?.trim() || null : current.storeName ?? null;
  const cleanManualAddress =
    payload.manualAddress !== undefined
      ? payload.manualAddress?.trim() || null
      : current.manualAddress ?? null;
  const nextLat = payload.latitude !== undefined ? payload.latitude : current.latitude ?? null;
  const nextLng = payload.longitude !== undefined ? payload.longitude : current.longitude ?? null;
  const now = new Date().toISOString();

  await updateDoc(ref, {
    fullName: payload.fullName.trim(),
    phone: storedPhone,
    area: payload.area.trim(),
    storeName: cleanStoreName,
    manualAddress: cleanManualAddress,
    latitude: nextLat,
    longitude: nextLng,
    updatedAt: now,
  });

  // Sync primary single address doc
  const addrCol = collection(firestoreDb, 'users', id, 'addresses');
  const addrSnap = await getDocs(addrCol);
  const addressBody = {
    label: 'عنوان التوصيل',
    governorate: payload.area.trim(),
    city: 'الإسكندرية',
    area: payload.area.trim(),
    street: cleanManualAddress || payload.area.trim(),
    building: null,
    floor: null,
    apartment: null,
    landmark: null,
    latitude: nextLat,
    longitude: nextLng,
    isDefault: true,
    deliveryNotes: null,
  };
  if (addrSnap.docs.length > 0) {
    const primary =
      addrSnap.docs.find((d) => (d.data() as { isDefault?: boolean }).isDefault) ?? addrSnap.docs[0];
    const batch = writeBatch(firestoreDb);
    batch.set(primary.ref, addressBody);
    addrSnap.docs.forEach((d) => {
      if (d.id !== primary.id) batch.delete(d.ref);
    });
    await batch.commit();
  } else {
    await addDoc(addrCol, addressBody);
  }

  const customers = await fetchCustomers({});
  const updated = customers.find((c) => c.id === id);
  if (updated) return updated;
  throw new Error('تعذر جلب بيانات العميل بعد التحديث');
}

export async function deleteCustomer(id: string): Promise<void> {
  await updateDoc(doc(firestoreDb, 'users', id), {
    deletedAt: new Date().toISOString(),
    isActive: false,
    updatedAt: new Date().toISOString(),
  });
}

export async function fetchCustomerOrders(customerId: string): Promise<Order[]> {
  const snap = await getDocs(
    query(
      collection(firestoreDb, 'orders'),
      where('userId', '==', customerId),
      orderBy('placedAt', 'desc'),
    ),
  );
  return snap.docs.map((d) => mapOrder(d.id, d.data() as FirestoreOrderDoc));
}

export async function fetchCustomerDirectory(): Promise<User[]> {
  const usersSnap = await getDocs(
    query(collection(firestoreDb, 'users'), where('role', '==', 'customer')),
  );
  return usersSnap.docs
    .map((d) => ({ id: d.id, data: d.data() as FirestoreUserDoc }))
    .filter(({ data }) => !data.deletedAt && data.isActive)
    .map(({ id, data }) => mapCustomer(id, data, []))
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}
