import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState } from '@/components/ui/StateViews';
import { STRINGS } from '@/constants/strings';
import {
  useCreateServiceArea,
  useDeleteServiceArea,
  useServiceAreas,
  useUpdateServiceArea,
} from '@/features/marketing/hooks/useMarketing';
import { formatCurrency, formatNumber } from '@/lib/format';
import type { ServiceArea } from '@/types/domain';

export function AreasPage() {
  const { data: areas = [], isLoading, isError, refetch } = useServiceAreas();
  const { mutateAsync: addArea, isPending: addingArea } = useCreateServiceArea();
  const { mutateAsync: editArea, isPending: editingArea } = useUpdateServiceArea();
  const { mutateAsync: removeArea, isPending: deleting } = useDeleteServiceArea();

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ServiceArea | null>(null);
  const [areaName, setAreaName] = useState('');
  const [minItemsInput, setMinItemsInput] = useState('0');
  const [minTotalInput, setMinTotalInput] = useState('0');
  const [deletingArea, setDeletingArea] = useState<ServiceArea | null>(null);

  const openAddModal = () => {
    setEditingItem(null);
    setAreaName('');
    setMinItemsInput('0');
    setMinTotalInput('0');
    setFormModalOpen(true);
  };

  const openEditModal = (area: ServiceArea) => {
    setEditingItem(area);
    setAreaName(area.name);
    setMinItemsInput(String(area.minItemsCount ?? 0));
    setMinTotalInput(String(area.minOrderTotal ?? 0));
    setFormModalOpen(true);
  };

  const closeFormModal = () => {
    setFormModalOpen(false);
    setEditingItem(null);
  };

  const handleSaveArea = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = areaName.trim();
    if (!cleanName) {
      toast.error(STRINGS.common.requiredField);
      return;
    }

    const parsedMinItems = Number(minItemsInput.trim() || '0');
    const parsedMinTotal = Number(minTotalInput.trim() || '0');
    if (
      !Number.isFinite(parsedMinItems) ||
      parsedMinItems < 0 ||
      !Number.isFinite(parsedMinTotal) ||
      parsedMinTotal < 0
    ) {
      toast.error('يرجى إدخال أرقام صحيحة وغير سالبة للحد الأدنى');
      return;
    }

    try {
      if (editingItem) {
        await editArea({
          id: editingItem.id,
          name: cleanName,
          minItemsCount: Math.floor(parsedMinItems),
          minOrderTotal: parsedMinTotal,
        });
        toast.success('تم تحديث بيانات المنطقة بنجاح');
      } else {
        await addArea({
          name: cleanName,
          minItemsCount: Math.floor(parsedMinItems),
          minOrderTotal: parsedMinTotal,
        });
        toast.success('تم إضافة المنطقة بنجاح');
      }
      closeFormModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : STRINGS.common.errorMessage;
      toast.error(msg || STRINGS.common.errorMessage);
    }
  };

  return (
    <AdminLayout title="إدارة المناطق">
      <div className="flex flex-col gap-base">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <div className="flex items-center gap-sm">
            <h2 className="font-headline text-title-lg text-on-surface">المناطق المتاحة للتوصيل</h2>
            <Badge variant="mint">{formatNumber(areas.length)} منطقة</Badge>
          </div>
          <Button type="button" variant="primary" size="md" onClick={openAddModal}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة المنطقة</span>
          </Button>
        </div>

        <Card className="flex flex-col gap-md">
          {isLoading ? (
            <p className="font-body text-body-md text-on-surface-subtle py-lg text-center">
              {STRINGS.common.loading}
            </p>
          ) : isError ? (
            <ErrorState onRetry={refetch} />
          ) : areas.length === 0 ? (
            <EmptyState
              title="لا توجد مناطق مضافة بعد"
              subtitle="أضف المناطق وحدد الحد الأدنى للأصناف وقيمة الفاتورة لكل منطقة."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-md">
              {areas.map((area) => (
                <div
                  key={area.id}
                  className="p-md rounded-lg border border-outline-subtle bg-surface flex flex-col justify-between gap-md"
                >
                  <div className="flex items-start justify-between gap-sm">
                    <div className="flex items-center gap-sm min-w-0">
                      <div className="w-9 h-9 rounded-md bg-mint-surface text-primary flex items-center justify-center shrink-0">
                        <MapPin className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <span className="font-title text-title-md text-on-surface truncate">
                        {area.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-xs shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={STRINGS.common.edit}
                        onClick={() => openEditModal(area)}
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        aria-label={STRINGS.common.delete}
                        onClick={() => setDeletingArea(area)}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-xs pt-xs border-t border-outline-subtle">
                    <Badge variant={area.minItemsCount > 0 ? 'mint' : 'neutral'}>
                      {area.minItemsCount > 0
                        ? `الحد الأدنى للأصناف: ${formatNumber(area.minItemsCount)} صنف`
                        : 'الأصناف: بدون حد'}
                    </Badge>
                    <Badge variant={area.minOrderTotal > 0 ? 'mint' : 'neutral'}>
                      {area.minOrderTotal > 0
                        ? `الحد الأدنى للفاتورة: ${formatCurrency(area.minOrderTotal)}`
                        : 'الفاتورة: بدون حد'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Add / Edit Area Modal */}
      <Modal
        open={formModalOpen}
        onClose={closeFormModal}
        title={editingItem ? 'تعديل بيانات المنطقة' : 'إضافة منطقة جديدة'}
      >
        <form onSubmit={handleSaveArea} className="flex flex-col gap-md" noValidate>
          <Input
            label="اسم المنطقة"
            placeholder="مثال: البيطاش أو الهانوفيل"
            value={areaName}
            onChange={(e) => setAreaName(e.target.value)}
          />
          <Input
            label="الحد الأدنى لعدد الأصناف في الفاتورة"
            type="number"
            min={0}
            step={1}
            dir="ltr"
            placeholder="مثال: 3 (أو 0 لعدم التقييد)"
            value={minItemsInput}
            onChange={(e) => setMinItemsInput(e.target.value)}
          />
          <Input
            label="الحد الأدنى لقيمة التوتال للفاتورة (ج.م)"
            type="number"
            min={0}
            step="0.5"
            dir="ltr"
            placeholder="مثال: 500 (أو 0 لعدم التقييد)"
            value={minTotalInput}
            onChange={(e) => setMinTotalInput(e.target.value)}
          />
          <div className="flex items-center gap-sm pt-sm">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={addingArea || editingArea}
            >
              {STRINGS.common.save}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={closeFormModal}>
              {STRINGS.common.cancel}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={deletingArea !== null}
        onClose={() => setDeletingArea(null)}
        isLoading={deleting}
        message={
          deletingArea
            ? `هل أنت متأكد من حذف منطقة «${deletingArea.name}»؟`
            : STRINGS.common.confirmDeleteGeneric
        }
        onConfirm={async () => {
          if (!deletingArea) return;
          try {
            await removeArea(deletingArea.id);
            toast.success('تم حذف المنطقة بنجاح');
            setDeletingArea(null);
          } catch (err) {
            const msg = err instanceof Error ? err.message : STRINGS.common.errorMessage;
            toast.error(msg || STRINGS.common.errorMessage);
          }
        }}
      />
    </AdminLayout>
  );
}
