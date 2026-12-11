import { Check, LocateFixed, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { formatLatLngCoords } from '@/lib/geocoding';

const DEFAULT_COORDS = { latitude: 31.2001, longitude: 29.9187 };

interface WebMapPickerModalProps {
  open: boolean;
  initialLatitude?: number | null;
  initialLongitude?: number | null;
  onClose: () => void;
  onConfirm: (coords: { latitude: number; longitude: number }) => void;
}

function buildWebLeafletSrcDoc(lat: number, lng: number): string {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; }</style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    var map = L.map('map').setView([${lat}, ${lng}], 15);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '' }).addTo(map);
    var marker = L.marker([${lat}, ${lng}], { draggable: true }).addTo(map);
    function postCoords(newLat, newLng) {
      window.parent.postMessage({ type: 'tazaj-map-coords', latitude: newLat, longitude: newLng }, '*');
    }
    map.on('click', function(e) {
      marker.setLatLng(e.latlng);
      postCoords(e.latlng.lat, e.latlng.lng);
    });
    marker.on('dragend', function() {
      var pos = marker.getLatLng();
      postCoords(pos.lat, pos.lng);
    });
    window.addEventListener('message', function(ev) {
      if (ev.data && ev.data.type === 'tazaj-map-move') {
        marker.setLatLng([ev.data.latitude, ev.data.longitude]);
        map.setView([ev.data.latitude, ev.data.longitude], 16, { animate: true });
      }
    });
  </script>
</body>
</html>`;
}

export function WebMapPickerModal({
  open,
  initialLatitude,
  initialLongitude,
  onClose,
  onConfirm,
}: WebMapPickerModalProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const startCoords = useMemo(
    () => ({
      latitude: initialLatitude ?? DEFAULT_COORDS.latitude,
      longitude: initialLongitude ?? DEFAULT_COORDS.longitude,
    }),
    [initialLatitude, initialLongitude],
  );
  const [selected, setSelected] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);

  const activeCoords = selected ?? startCoords;
  const srcDoc = useMemo(
    () => buildWebLeafletSrcDoc(startCoords.latitude, startCoords.longitude),
    [startCoords.latitude, startCoords.longitude],
  );

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const onMsg = (event: MessageEvent) => {
      if (
        event.data &&
        typeof event.data === 'object' &&
        (event.data as { type?: string }).type === 'tazaj-map-coords'
      ) {
        const { latitude, longitude } = event.data as { latitude?: number; longitude?: number };
        if (typeof latitude === 'number' && typeof longitude === 'number') {
          setSelected({ latitude, longitude });
        }
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [open]);

  const handleUseCurrent = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast.error('المتصفح لا يدعم تحديد الموقع الحالي');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        setSelected(coords);
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'tazaj-map-move', ...coords },
          '*',
        );
        setLocating(false);
        toast.success('تم تحديد موقعك الحالي');
      },
      () => {
        setLocating(false);
        toast.error('تعذر الوصول للموقع الحالي من المتصفح');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  return (
    <Modal open={open} onClose={onClose} title="تحديد الموقع من الخريطة" maxWidthClass="max-w-2xl">
      <div className="flex flex-col gap-md">
        <div className="w-full h-80 rounded-lg overflow-hidden border border-outline-subtle">
          <iframe
            ref={iframeRef}
            title="خريطة تحديد الموقع"
            srcDoc={srcDoc}
            className="w-full h-full border-0"
          />
        </div>

        <div className="flex items-center justify-between gap-sm flex-wrap">
          <span dir="ltr" className="font-body text-body-sm text-primary tabular-nums">
            {formatLatLngCoords(activeCoords.latitude, activeCoords.longitude)}
          </span>
          <div className="flex items-center gap-sm">
            <Button type="button" variant="mint-outline" size="sm" isLoading={locating} onClick={handleUseCurrent}>
              <LocateFixed className="w-4 h-4" aria-hidden="true" />
              <span>موقعي الحالي</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                onConfirm(activeCoords);
                setSelected(null);
                onClose();
              }}
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>تأكيد الموقع</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              <X className="w-4 h-4" aria-hidden="true" />
              <span>إلغاء</span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
