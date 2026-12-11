import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, ChevronUp, Link2, LocateFixed, Map as MapIcon, MapPin, Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { legacyCreateColumnHelper, type LegacyColumnDef } from '@tanstack/react-table/legacy';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { ResolvedAddressText } from '@/components/ui/ResolvedAddressText';
import { Select } from '@/components/ui/Select';
import { EmptyState, ErrorState } from '@/components/ui/StateViews';
import { STRINGS } from '@/constants/strings';
import { WebMapPickerModal } from '@/features/customers/components/WebMapPickerModal';
import {
  useCustomerOrders,
  useCustomers,
  useDeleteCustomer,
  useUpdateCustomer,
  useUpdateCustomerStatus,
} from '@/features/customers/hooks/useCustomers';
import { useServiceAreas } from '@/features/marketing/hooks/useMarketing';
import { env } from '@/lib/env';
import { formatCurrency, formatNumber, formatShortDate } from '@/lib/format';
import { formatLatLngCoords, resolveGoogleMapsLocation } from '@/lib/geocoding';
import { getImageUrl } from '@/lib/images';
import { isValidPhoneNumber } from '@/lib/phoneAuth';
import { firebaseAuth } from '@/services/firebase/app';
import type { User } from '@/types/domain';

const editCustomerSchema = z.object({
  fullName: z.string().trim().min(2, STRINGS.common.requiredField),
  phone: z.string().trim().refine(isValidPhoneNumber, STRINGS.auth.phoneInvalid),
  area: z.string().trim().min(2, STRINGS.common.requiredField),
  storeName: z.string().optional(),
  manualAddress: z.string().optional(),
  newPassword: z
    .string()
    .optional()
    .refine((val) => !val || val.trim().length === 0 || val.trim().length >= 6, {
      message: STRINGS.auth.passwordMin,
    }),
});

type EditCustomerValues = z.infer<typeof editCustomerSchema>;

const columnHelper = legacyCreateColumnHelper<User>();

export function CustomersPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [selectedCustomer, setSelectedCustomer] = useState<User | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<User | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<User | null>(null);

  const [editCoords, setEditCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [mapsLink, setMapsLink] = useState('');
  const [resolvingLink, setResolvingLink] = useState(false);
  const [locating, setLocating] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);

  const {
    data: customers = [],
    isLoading,
    isError,
    refetch,
  } = useCustomers({ status: statusFilter, search });
  const { data: serviceAreas = [] } = useServiceAreas();

  const { data: customerOrders = [], isLoading: isOrdersLoading } = useCustomerOrders(
    selectedCustomer?.id ?? null,
  );
  const { mutateAsync: updateStatus, isPending: isUpdatingStatus } = useUpdateCustomerStatus();
  const { mutateAsync: updateCustomerMutate, isPending: isSavingEdit } = useUpdateCustomer();
  const { mutateAsync: deleteCustomerMutate, isPending: isDeleting } = useDeleteCustomer();

  const editForm = useForm<EditCustomerValues>({
    resolver: zodResolver(editCustomerSchema),
  });

  const handleToggleStatus = async (customer: User) => {
    const nextStatus = customer.status === 'active' ? 'suspended' : 'active';
    const updated = await updateStatus({ id: customer.id, status: nextStatus });
    setSelectedCustomer(updated);
    toast.success(STRINGS.customers.statusUpdatedToast);
  };

  const openEditModal = (customer: User) => {
    setEditingCustomer(customer);
    setMapsLink('');
    setEditCoords(
      customer.latitude != null && customer.longitude != null
        ? { latitude: customer.latitude, longitude: customer.longitude }
        : null,
    );
    editForm.reset({
      fullName: customer.name,
      phone: customer.phone === 'غير مسجل' ? '' : customer.phone,
      area: customer.area,
      storeName: customer.storeName ?? '',
      manualAddress: customer.manualAddress ?? '',
      newPassword: '',
    });
  };

  const handleDetectCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast.error('المتصفح لا يدعم تحديد الموقع الحالي');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEditCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        setLocating(false);
        toast.success('تم تحديد الموقع الحالي بنجاح');
      },
      () => {
        setLocating(false);
        toast.error('تعذر الحصول على الموقع الحالي من المتصفح');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleResolveMapsLink = async () => {
    if (!mapsLink.trim()) {
      toast.error('أدخل رابط خرائط جوجل أولاً');
      return;
    }
    setResolvingLink(true);
    try {
      const idToken = (await firebaseAuth.currentUser?.getIdToken().catch(() => null)) ?? null;
      const coords = await resolveGoogleMapsLocation({
        url: mapsLink.trim(),
        workerBaseUrl: env.r2UploadUrl,
        idToken,
      });
      setEditCoords(coords);
      toast.success('تم استخراج الموقع من الرابط بنجاح');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر قراءة الرابط';
      toast.error(msg);
    } finally {
      setResolvingLink(false);
    }
  };

  const handleSaveEdit = async (values: EditCustomerValues) => {
    if (!editingCustomer) return;
    try {
      await updateCustomerMutate({
        id: editingCustomer.id,
        payload: {
          fullName: values.fullName,
          phone: values.phone,
          area: values.area,
          storeName: values.storeName?.trim() || null,
          manualAddress: values.manualAddress?.trim() || null,
          latitude: editCoords?.latitude ?? null,
          longitude: editCoords?.longitude ?? null,
          ...(values.newPassword?.trim() ? { newPassword: values.newPassword.trim() } : {}),
        },
      });
      toast.success(STRINGS.customers.updatedToast);
      setEditingCustomer(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : STRINGS.common.errorMessage;
      toast.error(msg || STRINGS.common.errorMessage);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCustomer) return;
    try {
      await deleteCustomerMutate(deletingCustomer.id);
      if (selectedCustomer?.id === deletingCustomer.id) {
        setSelectedCustomer(null);
      }
      toast.success(STRINGS.customers.deletedToast);
      setDeletingCustomer(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : STRINGS.common.errorMessage;
      toast.error(msg || STRINGS.common.errorMessage);
    }
  };

  const areaOptions = useMemo(() => {
    const opts = serviceAreas.map((a) => ({ value: a.name, label: a.name }));
    const currentArea = editingCustomer?.area?.trim();
    if (currentArea && !opts.some((o) => o.value === currentArea)) {
      opts.unshift({ value: currentArea, label: currentArea });
    }
    return opts;
  }, [editingCustomer?.area, serviceAreas]);

  const columns = useMemo(
    () =>
      [
        columnHelper.accessor('name', {
          header: STRINGS.customers.columns.customer,
          cell: (info) => {
            const customer = info.row.original;
            const suspended = customer.status === 'suspended';
            return (
              <div className="flex items-center gap-sm">
                {customer.avatarKey ? (
                  <img
                    src={getImageUrl(customer.avatarKey)}
                    alt={customer.name}
                    className="w-9 h-9 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-headline text-title-sm shrink-0 ${
                      suspended
                        ? 'bg-surface-subtle text-on-surface-muted'
                        : 'bg-mint-surface text-primary-deep'
                    }`}
                  >
                    {customer.name.charAt(0)}
                  </div>
                )}
                <div className="flex flex-col">
                  <span className="font-title text-title-sm text-on-surface">{customer.name}</span>
                  {customer.storeName ? (
                    <span className="font-body text-body-sm text-primary">{customer.storeName}</span>
                  ) : null}
                </div>
              </div>
            );
          },
        }),
        columnHelper.accessor('phone', {
          header: STRINGS.customers.columns.phone,
          cell: (info) => (
            <span
              dir="ltr"
              className="inline-block font-body text-body-sm text-on-surface-muted tabular-nums"
            >
              {info.getValue()}
            </span>
          ),
        }),
        columnHelper.accessor('area', {
          header: STRINGS.customers.columns.area,
          cell: (info) => {
            const customer = info.row.original;
            return (
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-body-sm text-on-surface">{info.getValue()}</span>
                {customer.manualAddress ? (
                  <span className="font-body text-body-sm text-on-surface-subtle">
                    {customer.manualAddress}
                  </span>
                ) : (
                  <ResolvedAddressText
                    latitude={customer.latitude}
                    longitude={customer.longitude}
                    fallback=""
                  />
                )}
              </div>
            );
          },
        }),
        columnHelper.display({
          id: 'location',
          header: STRINGS.customers.columns.location,
          cell: (info) => {
            const { latitude, longitude } = info.row.original;
            if (latitude == null || longitude == null) {
              return (
                <span className="font-body text-body-sm text-on-surface-subtle">
                  {STRINGS.customers.noLocationLabel}
                </span>
              );
            }
            return (
              <a
                href={`https://www.google.com/maps?q=${latitude},${longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-xs font-label text-label-sm text-primary hover:underline"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{STRINGS.customers.openMapLabel}</span>
              </a>
            );
          },
        }),
        columnHelper.accessor('totalSpent', {
          header: STRINGS.customers.columns.totalSpent,
          cell: (info) => (
            <span className="font-headline text-title-sm text-primary tabular-nums">
              {formatCurrency(info.getValue())}
            </span>
          ),
        }),
        columnHelper.accessor('status', {
          header: STRINGS.customers.columns.status,
          cell: (info) => {
            const suspended = info.getValue() === 'suspended';
            return (
              <Badge variant={suspended ? 'error' : 'mint'}>
                {suspended
                  ? STRINGS.customers.statusSuspended
                  : STRINGS.customers.statusActive}
              </Badge>
            );
          },
        }),
        columnHelper.display({
          id: 'actions',
          header: STRINGS.customers.columns.action,
          cell: (info) => {
            const customer = info.row.original;
            return (
              <div className="flex items-center gap-xs">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-primary"
                  onClick={() => setSelectedCustomer(customer)}
                >
                  {STRINGS.customers.viewHistoryBtn}
                </Button>
                <button
                  type="button"
                  aria-label={STRINGS.common.edit}
                  onClick={() => openEditModal(customer)}
                  className="w-8 h-8 rounded-md bg-surface border border-outline-subtle text-primary hover:bg-mint-surface flex items-center justify-center transition-colors duration-state-change"
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={STRINGS.common.delete}
                  onClick={() => setDeletingCustomer(customer)}
                  className="w-8 h-8 rounded-md bg-surface border border-outline-subtle text-error hover:bg-error-container flex items-center justify-center transition-colors duration-state-change"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            );
          },
        }),
      ] as LegacyColumnDef<User, unknown>[],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const editCoordsText = formatLatLngCoords(editCoords?.latitude, editCoords?.longitude);

  return (
    <AdminLayout
      title={STRINGS.customers.pageTitle}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={STRINGS.customers.searchPlaceholder}
    >
      <Card padded={false} className="overflow-hidden">
        <div className="px-lg py-md border-b border-outline-subtle flex items-center justify-between gap-md flex-wrap">
          <h2 className="font-headline text-title-lg text-on-surface tabular-nums">
            {STRINGS.customers.registeredTitle} ({formatNumber(customers.length)})
          </h2>
          <div className="w-44">
            <Select
              aria-label={STRINGS.customers.columns.status}
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')
              }
              options={[
                { value: 'all', label: STRINGS.customers.statusFilter.all },
                { value: 'active', label: STRINGS.customers.statusFilter.active },
                { value: 'suspended', label: STRINGS.customers.statusFilter.suspended },
              ]}
            />
          </div>
        </div>

        {isError ? (
          <ErrorState onRetry={refetch} />
        ) : (
          <DataTable data={customers} columns={columns} isLoading={isLoading} />
        )}
      </Card>

      {/* Edit Customer Modal */}
      <Modal
        open={editingCustomer !== null}
        onClose={() => setEditingCustomer(null)}
        title={STRINGS.customers.editModalTitle}
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={editForm.handleSubmit(handleSaveEdit)}
          className="flex flex-col gap-md"
          noValidate
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-md">
            <Input
              label={STRINGS.customers.nameLabel}
              error={editForm.formState.errors.fullName?.message}
              {...editForm.register('fullName')}
            />
            <Input
              label={STRINGS.customers.phoneLabel}
              type="tel"
              dir="ltr"
              error={editForm.formState.errors.phone?.message}
              {...editForm.register('phone')}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-md">
            <Input
              label="اسم المحل"
              placeholder="مثال: سوبر ماركت النور"
              {...editForm.register('storeName')}
            />
            {areaOptions.length > 0 ? (
              <Select
                label={STRINGS.customers.areaLabel}
                options={areaOptions}
                error={editForm.formState.errors.area?.message}
                {...editForm.register('area')}
              />
            ) : (
              <Input
                label={STRINGS.customers.areaLabel}
                error={editForm.formState.errors.area?.message}
                {...editForm.register('area')}
              />
            )}
          </div>

          <Input
            label="العنوان المكتوب بالإيد"
            placeholder="الشارع، رقم العمارة، علامة مميزة"
            {...editForm.register('manualAddress')}
          />

          {/* Location Picker Section */}
          <div className="p-md rounded-lg bg-surface border border-outline-subtle flex flex-col gap-sm">
            <div className="flex items-center justify-between gap-sm flex-wrap">
              <span className="font-label text-label-md text-on-surface">موقع العميل</span>
              {editCoordsText ? (
                <span dir="ltr" className="font-body text-body-sm text-primary tabular-nums">
                  {editCoordsText}
                </span>
              ) : (
                <span className="font-body text-body-sm text-on-surface-subtle">
                  غير محدد
                </span>
              )}
            </div>

            <div className="flex items-center gap-sm flex-wrap">
              <Button
                type="button"
                variant="mint-outline"
                size="sm"
                isLoading={locating}
                onClick={handleDetectCurrentLocation}
              >
                <LocateFixed className="w-4 h-4" aria-hidden="true" />
                <span>تحديد الموقع الحالي</span>
              </Button>
              <Button
                type="button"
                variant="mint"
                size="sm"
                onClick={() => setMapModalOpen(true)}
              >
                <MapIcon className="w-4 h-4" aria-hidden="true" />
                <span>اختيار من الخريطة</span>
              </Button>
            </div>

            <div className="flex items-end gap-xs">
              <div className="flex-1">
                <Input
                  label="أو لصق رابط خرائط جوجل"
                  placeholder="https://maps.google.com/..."
                  dir="ltr"
                  value={mapsLink}
                  onChange={(e) => setMapsLink(e.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                isLoading={resolvingLink}
                onClick={handleResolveMapsLink}
              >
                <Link2 className="w-4 h-4" aria-hidden="true" />
                <span>استخراج</span>
              </Button>
            </div>
          </div>

          <Input
            label="كلمة المرور الجديدة (اختياري)"
            type="password"
            placeholder="اتركه فارغاً إذا لا تريد تغييره"
            error={editForm.formState.errors.newPassword?.message}
            {...editForm.register('newPassword')}
          />

          <div className="flex items-center gap-sm pt-sm">
            <Button type="submit" variant="primary" size="lg" isLoading={isSavingEdit} className="flex-1">
              {STRINGS.common.save}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setEditingCustomer(null)}
            >
              {STRINGS.common.cancel}
            </Button>
          </div>
        </form>
      </Modal>

      <WebMapPickerModal
        open={mapModalOpen}
        initialLatitude={editCoords?.latitude}
        initialLongitude={editCoords?.longitude}
        onClose={() => setMapModalOpen(false)}
        onConfirm={(coords) => {
          setEditCoords(coords);
          toast.success('تم تحديد الموقع من الخريطة بنجاح');
        }}
      />

      {/* Delete Customer Confirm Modal */}
      <ConfirmModal
        open={deletingCustomer !== null}
        onClose={() => setDeletingCustomer(null)}
        onConfirm={handleConfirmDelete}
        isLoading={isDeleting}
        message={
          deletingCustomer
            ? `هل أنت متأكد من حذف العميل «${deletingCustomer.name}»؟ ${STRINGS.customers.confirmDeleteMsg}`
            : STRINGS.common.confirmDeleteGeneric
        }
      />

      {/* Customer Orders History Modal */}
      <Modal
        open={selectedCustomer !== null}
        onClose={() => {
          setSelectedCustomer(null);
          setExpandedOrderId(null);
        }}
        title={
          selectedCustomer
            ? `${STRINGS.customers.historyModalTitle} — ${selectedCustomer.name}`
            : ''
        }
      >
        {selectedCustomer ? (
          <div className="flex flex-col gap-md">
            <div className="p-md rounded-md bg-surface border border-outline-subtle flex items-center justify-between gap-md flex-wrap">
              <div className="flex flex-col gap-xs">
                <span className="font-body text-body-sm text-on-surface-muted">
                  {selectedCustomer.area}
                  {selectedCustomer.storeName ? ` • ${selectedCustomer.storeName}` : ''}
                </span>
                {selectedCustomer.manualAddress ? (
                  <span className="font-body text-body-sm text-on-surface">
                    {selectedCustomer.manualAddress}
                  </span>
                ) : null}
                <span dir="ltr" className="font-body text-body-md text-on-surface tabular-nums">
                  {selectedCustomer.phone}
                </span>
                {selectedCustomer.latitude != null && selectedCustomer.longitude != null ? (
                  <a
                    href={`https://www.google.com/maps?q=${selectedCustomer.latitude},${selectedCustomer.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-xs font-label text-label-sm text-primary hover:underline"
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span dir="ltr" className="tabular-nums">
                      {selectedCustomer.latitude.toFixed(5)}, {selectedCustomer.longitude.toFixed(5)}
                    </span>
                  </a>
                ) : null}
              </div>
              <Button
                variant={selectedCustomer.status === 'active' ? 'danger' : 'mint-outline'}
                size="sm"
                isLoading={isUpdatingStatus}
                onClick={() => handleToggleStatus(selectedCustomer)}
              >
                {STRINGS.customers.toggleStatusBtn}
              </Button>
            </div>

            {isOrdersLoading ? (
              <p className="font-body text-body-md text-on-surface-subtle text-center py-lg">
                {STRINGS.common.loading}
              </p>
            ) : customerOrders.length === 0 ? (
              <EmptyState title={STRINGS.customers.noOrdersForCustomer} />
            ) : (
              <div className="divide-y divide-outline-subtle border border-outline-subtle rounded-md px-md max-h-[52vh] overflow-y-auto">
                {customerOrders.map((order) => {
                  const isExpanded = expandedOrderId === order.id;
                  return (
                    <div key={order.id} className="py-md flex flex-col gap-sm">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOrderId((prev) => (prev === order.id ? null : order.id))
                        }
                        className="w-full text-start flex items-center justify-between gap-md hover:opacity-85 transition-opacity"
                      >
                        <div className="flex flex-col gap-xs min-w-0">
                          <div className="flex items-center gap-xs flex-wrap">
                            <span
                              dir="ltr"
                              className="inline-block font-title text-title-sm text-on-surface tabular-nums"
                            >
                              {order.code || `#${order.id.slice(0, 8)}`}
                            </span>
                            <Badge variant={order.status === 'cancelled' ? 'error' : 'mint'}>
                              {STRINGS.orders.statusLabels[order.status]}
                            </Badge>
                          </div>
                          <span className="font-body text-body-sm text-on-surface-subtle">
                            {formatShortDate(order.createdAt)} • {formatNumber(order.itemsCount)}{' '}
                            {STRINGS.activeCarts.itemsSuffix}
                          </span>
                        </div>
                        <div className="flex items-center gap-xs shrink-0">
                          <span className="font-headline text-title-sm text-primary tabular-nums">
                            {formatCurrency(order.total)}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-primary" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-on-surface-muted" aria-hidden="true" />
                          )}
                        </div>
                      </button>

                      {isExpanded ? (
                        <div className="pt-sm border-t border-outline-subtle flex flex-col gap-sm">
                          <span className="font-body text-body-sm text-on-surface-muted">
                            {STRINGS.orders.customerAddress}:{' '}
                            <ResolvedAddressText
                              latitude={order.customerLatitude}
                              longitude={order.customerLongitude}
                              fallback={order.customerAddress || order.customerArea}
                              className="font-body text-body-sm text-on-surface"
                            />
                          </span>

                          <div className="flex flex-col gap-xs">
                            {order.items.map((item, idx) => (
                              <div
                                key={`${item.productId}-${idx}`}
                                className="p-sm rounded-md border border-outline-subtle bg-surface flex items-center justify-between gap-sm"
                              >
                                <div className="flex items-center gap-sm min-w-0">
                                  <img
                                    src={getImageUrl(item.imageKey)}
                                    alt={item.name}
                                    className="w-9 h-9 rounded object-cover bg-surface-card border border-outline-subtle shrink-0"
                                  />
                                  <div className="flex flex-col min-w-0">
                                    <span className="font-title text-title-sm text-on-surface truncate">
                                      {item.name}
                                    </span>
                                    <span className="font-body text-body-sm text-on-surface-subtle tabular-nums">
                                      {formatNumber(item.quantity)} × {formatCurrency(item.unitPrice)}
                                    </span>
                                  </div>
                                </div>
                                <span className="font-headline text-title-sm text-primary tabular-nums shrink-0">
                                  {formatCurrency(item.unitPrice * item.quantity)}
                                </span>
                              </div>
                            ))}
                          </div>

                          <div className="p-sm rounded-md bg-surface border border-outline-subtle flex flex-col gap-xs text-body-sm">
                            <div className="flex items-center justify-between">
                              <span className="text-on-surface-muted">المجموع الفرعي</span>
                              <span className="font-title tabular-nums">
                                {formatCurrency(order.subtotal)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-on-surface-muted">رسوم التوصيل</span>
                              <span className="font-title tabular-nums">
                                {order.deliveryFee === 0 ? 'مجاني' : formatCurrency(order.deliveryFee)}
                              </span>
                            </div>
                            {order.discount > 0 ? (
                              <div className="flex items-center justify-between text-primary">
                                <span>
                                  خصم كوبون{order.promoCode ? ` (${order.promoCode})` : ''}
                                </span>
                                <span className="font-title tabular-nums">
                                  - {formatCurrency(order.discount)}
                                </span>
                              </div>
                            ) : null}
                            <div className="flex items-center justify-between pt-xs border-t border-outline-subtle">
                              <span className="font-headline text-title-sm text-on-surface">
                                {STRINGS.orders.columns.total}
                              </span>
                              <span className="font-headline text-title-md text-primary tabular-nums">
                                {formatCurrency(order.total)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </AdminLayout>
  );
}
