import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createServiceArea,
  deleteBanner,
  deleteCoupon,
  deleteServiceArea,
  fetchAppSettings,
  fetchBanners,
  fetchCoupons,
  fetchServiceAreas,
  sendBroadcastNotification,
  updateAppSettings,
  updateServiceArea,
  upsertBanner,
  upsertCoupon,
} from '../api/marketingApi';

export const marketingKeys = {
  coupons: ['coupons'] as const,
  banners: ['banners'] as const,
  settings: ['app-settings'] as const,
  areas: ['service-areas'] as const,
};

export function useCoupons() {
  return useQuery({ queryKey: marketingKeys.coupons, queryFn: fetchCoupons });
}

export function useUpsertCoupon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: upsertCoupon,
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.coupons }),
  });
}

export function useDeleteCoupon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteCoupon,
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.coupons }),
  });
}

export function useBanners() {
  return useQuery({ queryKey: marketingKeys.banners, queryFn: fetchBanners });
}

export function useUpsertBanner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: upsertBanner,
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.banners }),
  });
}

export function useDeleteBanner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteBanner,
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.banners }),
  });
}

export function useAppSettings() {
  return useQuery({ queryKey: marketingKeys.settings, queryFn: fetchAppSettings });
}

export function useUpdateAppSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateAppSettings,
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.settings }),
  });
}

export function useSendBroadcast() {
  return useMutation({ mutationFn: sendBroadcastNotification });
}

export function useServiceAreas() {
  return useQuery({ queryKey: marketingKeys.areas, queryFn: fetchServiceAreas });
}

export function useCreateServiceArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createServiceArea,
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.areas }),
  });
}

export function useUpdateServiceArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateServiceArea,
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.areas }),
  });
}

export function useDeleteServiceArea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteServiceArea,
    onSuccess: () => qc.invalidateQueries({ queryKey: marketingKeys.areas }),
  });
}
