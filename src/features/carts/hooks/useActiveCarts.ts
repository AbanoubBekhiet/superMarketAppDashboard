import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  fetchActiveCarts,
  staffUpdateCustomerCart,
  type CartOwnerMeta,
} from '@/features/carts/api/cartsApi';
import { firestoreDb } from '@/services/firebase/app';
import type { ActiveCart, CartItem } from '@/types/domain';

export const activeCartKeys = {
  all: ['active-carts'] as const,
  list: (search: string) => ['active-carts', search] as const,
};

export function useActiveCarts(search = '') {
  const qc = useQueryClient();

  useEffect(() => {
    let initial = true;
    const unsub = onSnapshot(
      collection(firestoreDb, 'carts'),
      () => {
        if (initial) {
          initial = false;
          return;
        }
        void qc.invalidateQueries({ queryKey: activeCartKeys.all });
      },
      () => undefined,
    );
    return () => unsub();
  }, [qc]);

  return useQuery({
    queryKey: activeCartKeys.list(search),
    queryFn: () => fetchActiveCarts(search),
  });
}

export function useStaffUpdateCustomerCart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ owner, items }: { owner: CartOwnerMeta; items: CartItem[] }) =>
      staffUpdateCustomerCart(owner, items),
    onMutate: async ({ owner, items }) => {
      await qc.cancelQueries({ queryKey: activeCartKeys.all });
      const previous = qc.getQueriesData<ActiveCart[]>({ queryKey: activeCartKeys.all });
      const valid = items.filter((i) => i.productId && i.quantity > 0);
      const itemsCount = valid.reduce((sum, i) => sum + i.quantity, 0);
      const subtotal = Number(
        valid.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0).toFixed(2),
      );
      const nextCart: ActiveCart = {
        userId: owner.userId,
        customerName: owner.customerName,
        customerPhone: owner.customerPhone,
        customerArea: owner.customerArea,
        items: valid,
        itemsCount,
        subtotal,
        updatedAt: new Date().toISOString(),
      };
      qc.setQueriesData<ActiveCart[]>({ queryKey: activeCartKeys.all }, (old) => {
        if (!old) return itemsCount > 0 ? [nextCart] : [];
        const without = old.filter((c) => c.userId !== owner.userId);
        return itemsCount > 0 ? [nextCart, ...without] : without;
      });
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      ctx?.previous.forEach(([key, data]) => qc.setQueryData(key, data));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: activeCartKeys.all }),
  });
}
