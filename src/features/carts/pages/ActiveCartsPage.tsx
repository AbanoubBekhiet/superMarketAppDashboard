import { Minus, Plus, Search, ShoppingBag, ShoppingCart, Trash2, UserPlus, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/StateViews';
import { STRINGS } from '@/constants/strings';
import type { CartOwnerMeta } from '@/features/carts/api/cartsApi';
import { useActiveCarts, useStaffUpdateCustomerCart } from '@/features/carts/hooks/useActiveCarts';
import { useCustomerDirectory } from '@/features/customers/hooks/useCustomers';
import { useProducts } from '@/features/products/hooks/useProducts';
import { formatCurrency, formatNumber, formatShortDate } from '@/lib/format';
import { getImageUrl } from '@/lib/images';
import type { ActiveCart, CartItem, Product, User } from '@/types/domain';

function buildItemKey(productId: string, weightOptionId?: string | null) {
  return `${productId}__${weightOptionId ?? ''}`;
}

function addProductToItems(items: CartItem[], product: Product): CartItem[] {
  const existingIdx = items.findIndex(
    (item) => item.productId === product.id && !item.weightOptionId,
  );
  if (existingIdx >= 0) {
    return items.map((item, idx) =>
      idx === existingIdx ? { ...item, quantity: item.quantity + 1 } : item,
    );
  }
  return [
    ...items,
    {
      productId: product.id,
      weightOptionId: null,
      name: product.name,
      imageKey: product.imageKey,
      unitLabel: product.unitLabel || 'عبوة',
      unitPrice: product.price,
      quantity: 1,
    },
  ];
}

function updateItemQuantity(
  items: CartItem[],
  productId: string,
  weightOptionId: string | null | undefined,
  delta: number,
): CartItem[] {
  return items
    .map((item) => {
      if (item.productId === productId && (item.weightOptionId ?? null) === (weightOptionId ?? null)) {
        return { ...item, quantity: item.quantity + delta };
      }
      return item;
    })
    .filter((item) => item.quantity > 0);
}

function removeItemFromList(
  items: CartItem[],
  productId: string,
  weightOptionId: string | null | undefined,
): CartItem[] {
  return items.filter(
    (item) =>
      !(item.productId === productId && (item.weightOptionId ?? null) === (weightOptionId ?? null)),
  );
}

export function ActiveCartsPage() {
  const [search, setSearch] = useState('');
  const { data: carts = [], isLoading, isError, refetch } = useActiveCarts(search);
  const { data: allCarts = [] } = useActiveCarts('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [draftItems, setDraftItems] = useState<CartItem[]>([]);
  const [lockCustomer, setLockCustomer] = useState(false);
  const { data: activeCustomers = [] } = useCustomerDirectory(editorOpen);
  const { data: products = [] } = useProducts();
  const { mutateAsync: saveCustomerCart, isPending: savingCart } = useStaffUpdateCustomerCart();

  const summary = useMemo(() => {
    const totalCarts = carts.length;
    const totalItems = carts.reduce((sum, c) => sum + c.itemsCount, 0);
    const totalValue = carts.reduce((sum, c) => sum + c.subtotal, 0);
    return { totalCarts, totalItems, totalValue };
  }, [carts]);

  const filteredCustomers = useMemo(() => {
    const q = customerFilter.trim().toLowerCase();
    const list = !q
      ? activeCustomers
      : activeCustomers.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            c.area.toLowerCase().includes(q),
        );
    return list.slice(0, 40);
  }, [activeCustomers, customerFilter]);

  const selectedCustomer: User | null = useMemo(
    () => activeCustomers.find((c) => c.id === selectedCustomerId) ?? null,
    [activeCustomers, selectedCustomerId],
  );

  const activeProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products
      .filter((p) => p.isActive !== false)
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [products, productSearch]);

  const draftSummary = useMemo(() => {
    const itemsCount = draftItems.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = draftItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    return { itemsCount, subtotal };
  }, [draftItems]);

  const ownerFromCart = (cart: ActiveCart): CartOwnerMeta => ({
    userId: cart.userId,
    customerName: cart.customerName,
    customerPhone: cart.customerPhone,
    customerArea: cart.customerArea,
  });

  const handleInlineUpdate = async (cart: ActiveCart, nextItems: CartItem[]) => {
    try {
      await saveCustomerCart({ owner: ownerFromCart(cart), items: nextItems });
      toast.success(nextItems.length === 0 ? 'تم تفريغ السلة بنجاح' : 'تم تحديث السلة بنجاح');
    } catch (err) {
      const msg = err instanceof Error ? err.message : STRINGS.common.errorMessage;
      toast.error(msg || STRINGS.common.errorMessage);
    }
  };

  const openCreateCartModal = () => {
    setLockCustomer(false);
    setSelectedCustomerId('');
    setCustomerFilter('');
    setProductSearch('');
    setDraftItems([]);
    setEditorOpen(true);
  };

  const openEditExistingCart = (cart: ActiveCart) => {
    setLockCustomer(true);
    setSelectedCustomerId(cart.userId);
    setCustomerFilter('');
    setProductSearch('');
    setDraftItems([...cart.items]);
    setEditorOpen(true);
  };

  const handleSelectCustomer = (customer: User) => {
    setSelectedCustomerId(customer.id);
    const existingCart = allCarts.find((c) => c.userId === customer.id);
    setDraftItems(existingCart ? [...existingCart.items] : []);
  };

  const handleSaveEditorCart = async () => {
    if (!selectedCustomerId) {
      toast.error('يرجى اختيار العميل أولاً');
      return;
    }
    const existingCart = allCarts.find((c) => c.userId === selectedCustomerId);
    const owner: CartOwnerMeta = selectedCustomer
      ? {
          userId: selectedCustomer.id,
          customerName: selectedCustomer.name,
          customerPhone: selectedCustomer.phone === 'غير مسجل' ? '' : selectedCustomer.phone,
          customerArea: selectedCustomer.area,
        }
      : existingCart
        ? ownerFromCart(existingCart)
        : {
            userId: selectedCustomerId,
            customerName: 'عميل طازج',
            customerPhone: '',
            customerArea: '',
          };

    try {
      await saveCustomerCart({ owner, items: draftItems });
      toast.success(draftItems.length === 0 ? 'تم تفريغ سلة العميل' : 'تم حفظ سلة العميل بنجاح');
      setEditorOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : STRINGS.common.errorMessage;
      toast.error(msg || STRINGS.common.errorMessage);
    }
  };

  return (
    <AdminLayout
      title={STRINGS.activeCarts.pageTitle}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder={STRINGS.activeCarts.searchPlaceholder}
    >
      <div className="flex flex-col gap-lg">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <p className="font-body text-body-md text-on-surface-muted">
            {STRINGS.activeCarts.subtitle}
          </p>
          <Button type="button" variant="primary" size="md" onClick={openCreateCartModal}>
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة سلة لعميل</span>
          </Button>
        </div>

        {/* Summary KPI Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-lg items-stretch">
          <Card className="flex flex-col justify-between gap-sm">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface-muted">
                {STRINGS.activeCarts.cartsCountLabel}
              </span>
              <span className="w-10 h-10 rounded-md bg-mint-surface text-primary flex items-center justify-center">
                <ShoppingCart className="w-5 h-5" aria-hidden="true" />
              </span>
            </div>
            <span className="font-headline text-display-lg-mobile text-on-surface tabular-nums">
              {formatNumber(summary.totalCarts)}
            </span>
          </Card>

          <Card className="flex flex-col justify-between gap-sm">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface-muted">
                {STRINGS.activeCarts.totalItemsLabel}
              </span>
              <span className="w-10 h-10 rounded-md bg-mint-surface text-primary flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" aria-hidden="true" />
              </span>
            </div>
            <span className="font-headline text-display-lg-mobile text-on-surface tabular-nums">
              {formatNumber(summary.totalItems)}
            </span>
          </Card>

          <Card className="flex flex-col justify-between gap-sm">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface-muted">
                {STRINGS.activeCarts.potentialValueLabel}
              </span>
              <span className="w-10 h-10 rounded-md bg-mint-surface text-primary flex items-center justify-center">
                <Wallet className="w-5 h-5" aria-hidden="true" />
              </span>
            </div>
            <span className="font-headline text-display-lg-mobile text-primary tabular-nums">
              {formatCurrency(summary.totalValue)}
            </span>
          </Card>
        </section>

        {isLoading ? (
          <CardSkeleton count={3} />
        ) : isError ? (
          <ErrorState onRetry={refetch} />
        ) : carts.length === 0 ? (
          <Card className="flex flex-col items-center gap-md py-xl">
            <EmptyState
              title={STRINGS.activeCarts.emptyTitle}
              subtitle="يمكنك اختيار أي عميل الآن وإضافة منتجات إلى سلته النشطة مباشرة."
            />
            <Button type="button" variant="primary" size="md" onClick={openCreateCartModal}>
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              <span>اختيار عميل وإضافة منتجات</span>
            </Button>
          </Card>
        ) : (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-lg items-stretch">
            {carts.map((cart) => (
              <Card key={cart.userId} className="flex flex-col justify-between gap-md">
                <header className="flex items-start justify-between gap-md pb-sm border-b border-outline-subtle">
                  <div className="flex flex-col gap-xs min-w-0">
                    <h2 className="font-headline text-title-md text-on-surface truncate">
                      {cart.customerName}
                    </h2>
                    <div className="flex items-center gap-sm flex-wrap text-body-sm text-on-surface-muted">
                      {cart.customerPhone ? (
                        <span dir="ltr" className="tabular-nums">
                          {cart.customerPhone}
                        </span>
                      ) : null}
                      {cart.customerArea ? <span>• {cart.customerArea}</span> : null}
                      {cart.updatedAt ? <span>• {formatShortDate(cart.updatedAt)}</span> : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-xs shrink-0">
                    <Badge variant="mint">
                      {formatNumber(cart.itemsCount)} {STRINGS.activeCarts.itemsSuffix}
                    </Badge>
                    <Button
                      type="button"
                      variant="mint-outline"
                      size="sm"
                      onClick={() => openEditExistingCart(cart)}
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>إضافة منتج</span>
                    </Button>
                  </div>
                </header>

                <div className="flex flex-col gap-xs">
                  {cart.items.map((item, idx) => (
                    <div
                      key={`${buildItemKey(item.productId, item.weightOptionId)}-${idx}`}
                      className="flex items-center justify-between gap-sm py-xs border-b border-outline-subtle/60 last:border-b-0"
                    >
                      <div className="flex items-center gap-sm min-w-0 flex-1">
                        <img
                          src={getImageUrl(item.imageKey)}
                          alt={item.name}
                          className="w-10 h-10 rounded-md object-cover bg-surface shrink-0"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-title text-title-sm text-on-surface truncate">
                            {item.name}
                          </span>
                          <span className="font-body text-body-sm text-on-surface-subtle tabular-nums">
                            {formatCurrency(item.unitPrice)} × {formatNumber(item.quantity)} ={' '}
                            {formatCurrency(item.unitPrice * item.quantity)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-xs shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={savingCart}
                          aria-label="إنقاص الكمية"
                          onClick={() =>
                            void handleInlineUpdate(
                              cart,
                              updateItemQuantity(cart.items, item.productId, item.weightOptionId, -1),
                            )
                          }
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </Button>
                        <span className="font-title text-title-sm text-on-surface w-6 text-center tabular-nums">
                          {formatNumber(item.quantity)}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={savingCart}
                          aria-label="زيادة الكمية"
                          onClick={() =>
                            void handleInlineUpdate(
                              cart,
                              updateItemQuantity(cart.items, item.productId, item.weightOptionId, 1),
                            )
                          }
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={savingCart}
                          aria-label={STRINGS.common.delete}
                          onClick={() =>
                            void handleInlineUpdate(
                              cart,
                              removeItemFromList(cart.items, item.productId, item.weightOptionId),
                            )
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <footer className="pt-sm border-t border-outline-subtle flex items-center justify-between">
                  <span className="font-title text-title-sm text-on-surface-muted">
                    {STRINGS.activeCarts.subtotalLabel}
                  </span>
                  <span className="font-headline text-title-lg text-primary tabular-nums">
                    {formatCurrency(cart.subtotal)}
                  </span>
                </footer>
              </Card>
            ))}
          </section>
        )}
      </div>

      {/* Create / Edit Customer Cart Modal */}
      {editorOpen ? (
        <Modal
          open
          onClose={() => setEditorOpen(false)}
          title={lockCustomer ? 'تعديل سلة العميل' : 'إضافة منتجات لسلة عميل'}
        >
        <div className="flex flex-col gap-md max-h-[75vh] overflow-y-auto pe-xs">
          {!lockCustomer ? (
            <div className="flex flex-col gap-xs p-sm rounded-lg bg-surface border border-outline-subtle">
              <span className="font-title text-title-sm text-on-surface">1. اختر العميل</span>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-on-surface-subtle absolute top-1/2 -translate-y-1/2 start-3"
                  aria-hidden="true"
                />
                <Input
                  placeholder="ابحث بالاسم أو رقم الهاتف أو المنطقة..."
                  value={customerFilter}
                  onChange={(e) => setCustomerFilter(e.target.value)}
                  className="ps-9"
                />
              </div>
              <div className="max-h-40 overflow-y-auto flex flex-col gap-xs mt-xs">
                {filteredCustomers.length === 0 ? (
                  <p className="font-body text-body-sm text-on-surface-subtle py-sm text-center">
                    لا يوجد عملاء مطابقون
                  </p>
                ) : (
                  filteredCustomers.map((customer) => {
                    const isSelected = selectedCustomerId === customer.id;
                    return (
                      <button
                        key={customer.id}
                        type="button"
                        onClick={() => handleSelectCustomer(customer)}
                        className={`w-full text-start px-md py-sm rounded-md border flex items-center justify-between gap-sm transition-colors ${
                          isSelected
                            ? 'bg-mint-surface border-primary'
                            : 'bg-surface-card border-outline-subtle hover:bg-surface'
                        }`}
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="font-title text-title-sm text-on-surface truncate">
                            {customer.name}
                          </span>
                          <span className="font-body text-body-sm text-on-surface-subtle">
                            {customer.phone} • {customer.area}
                          </span>
                        </div>
                        {isSelected ? <Badge variant="mint">مختار</Badge> : null}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : selectedCustomer ? (
            <div className="p-sm rounded-md bg-mint-surface border border-outline flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface">
                العميل: {selectedCustomer.name}
              </span>
              <span className="font-body text-body-sm text-on-surface-muted" dir="ltr">
                {selectedCustomer.phone}
              </span>
            </div>
          ) : null}

          {/* Add Products Section */}
          <div className="flex flex-col gap-xs p-sm rounded-lg bg-surface border border-outline-subtle">
            <span className="font-title text-title-sm text-on-surface">
              {lockCustomer ? 'إضافة منتجات للسلة' : '2. أضف المنتجات للسلة'}
            </span>
            <Input
              placeholder="ابحث عن منتج لإضافته..."
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
            />
            <div className="max-h-48 overflow-y-auto divide-y divide-outline-subtle mt-xs">
              {activeProducts.map((product) => (
                <div
                  key={product.id}
                  className="py-sm flex items-center justify-between gap-sm"
                >
                  <div className="flex items-center gap-sm min-w-0">
                    <img
                      src={getImageUrl(product.imageKey)}
                      alt={product.name}
                      className="w-9 h-9 rounded object-cover bg-surface-card shrink-0"
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="font-title text-title-sm text-on-surface truncate">
                        {product.name}
                      </span>
                      <span className="font-body text-body-sm text-primary tabular-nums">
                        {formatCurrency(product.price)} / {product.unitLabel}
                      </span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="mint"
                    size="sm"
                    onClick={() => setDraftItems((prev) => addProductToItems(prev, product))}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إضافة</span>
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* Draft Cart Items */}
          <div className="flex flex-col gap-xs p-sm rounded-lg bg-surface border border-outline-subtle">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface">محتويات السلة</span>
              <Badge variant="mint">{formatNumber(draftSummary.itemsCount)} منتج</Badge>
            </div>
            {draftItems.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-subtle py-sm text-center">
                لم يتم إضافة منتجات بعد
              </p>
            ) : (
              <div className="flex flex-col gap-xs">
                {draftItems.map((item, idx) => (
                  <div
                    key={`${buildItemKey(item.productId, item.weightOptionId)}-${idx}`}
                    className="flex items-center justify-between gap-sm py-xs border-b border-outline-subtle/60 last:border-b-0"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-title text-title-sm text-on-surface truncate">
                        {item.name}
                      </span>
                      <span className="font-body text-body-sm text-on-surface-subtle tabular-nums">
                        {formatCurrency(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                    <div className="flex items-center gap-xs shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setDraftItems((prev) =>
                            updateItemQuantity(prev, item.productId, item.weightOptionId, -1),
                          )
                        }
                      >
                        <Minus className="w-3 h-3" aria-hidden="true" />
                      </Button>
                      <span className="font-title text-title-sm w-6 text-center tabular-nums">
                        {formatNumber(item.quantity)}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setDraftItems((prev) =>
                            updateItemQuantity(prev, item.productId, item.weightOptionId, 1),
                          )
                        }
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() =>
                          setDraftItems((prev) =>
                            removeItemFromList(prev, item.productId, item.weightOptionId),
                          )
                        }
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="pt-xs border-t border-outline-subtle flex items-center justify-between">
              <span className="font-title text-title-sm text-on-surface-muted">
                {STRINGS.activeCarts.subtotalLabel}
              </span>
              <span className="font-headline text-title-md text-primary tabular-nums">
                {formatCurrency(draftSummary.subtotal)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-sm pt-xs">
            <Button
              type="button"
              variant="primary"
              size="lg"
              isLoading={savingCart}
              onClick={handleSaveEditorCart}
              className="flex-1"
            >
              {STRINGS.common.save}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setEditorOpen(false)}
            >
              {STRINGS.common.cancel}
            </Button>
          </div>
        </div>
      </Modal>
      ) : null}
    </AdminLayout>
  );
}
