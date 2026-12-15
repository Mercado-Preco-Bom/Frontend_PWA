import { Fragment, useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { DashboardDelivery, DashboardDriver } from '../../pages/Admin';

interface DeliveryMapProps {
  drivers: DashboardDriver[];
  deliveries?: DashboardDelivery[];
  selectedDeliveryId?: string | null;
}

type LatLngTuple = [number, number];

interface DeliveryCycle {
  index: number;
  startPos: LatLngTuple | null;
  startedAt: string | null;
  startDriverName: string | null;
  endPos: LatLngTuple | null;
  endedAt: string | null;
  endDriverName: string | null;
  endType: 'POSTPONED' | 'DELIVERED' | null;
  reason: string | null;
}

const createPinIcon = (bgColor: string, label: string) =>
  L.divIcon({
    className: 'custom-leaflet-pin',
    html: `<div style="background-color:${bgColor};color:#fff;padding:3px 8px;border-radius:9999px;font-size:10px;font-weight:800;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;transform:translate(-50%, -50%);">${label}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

const customerIcon = createPinIcon('#475569', 'CLIENTE');

const toPoint = (lat?: number | null, lng?: number | null): LatLngTuple | null => {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return [lat, lng];
};

const formatHour = (iso?: string | null) => {
  if (!iso) return '-';
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

const extractDeliveryCycles = (delivery: DashboardDelivery): DeliveryCycle[] => {
  const orderedAttempts = [...(delivery.attempts ?? [])]
    .filter((a) => a.action === 'STARTED' || a.action === 'POSTPONED' || a.action === 'DELIVERED')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const cycles: DeliveryCycle[] = [];
  let current: DeliveryCycle | null = null;

  for (const attempt of orderedAttempts) {
    const point = toPoint(attempt.latitude, attempt.longitude);

    if (attempt.action === 'STARTED') {
      if (current) {
        cycles.push(current);
      }
      current = {
        index: cycles.length + 1,
        startPos: point,
        startedAt: attempt.createdAt,
        startDriverName: attempt.driver?.name ?? null,
        endPos: null,
        endedAt: null,
        endDriverName: null,
        endType: null,
        reason: null,
      };
    } else if (attempt.action === 'POSTPONED') {
      if (!current) {
        current = {
          index: cycles.length + 1,
          startPos: null,
          startedAt: null,
          startDriverName: null,
          endPos: null,
          endedAt: null,
          endDriverName: null,
          endType: null,
          reason: null,
        };
      }
      current.endPos = point;
      current.endedAt = attempt.createdAt;
      current.endDriverName = attempt.driver?.name ?? current.startDriverName ?? null;
      current.endType = 'POSTPONED';
      current.reason = attempt.reason || null;
      cycles.push(current);
      current = null;
    } else if (attempt.action === 'DELIVERED') {
      if (!current) {
        current = {
          index: cycles.length + 1,
          startPos: toPoint(delivery.startLatitude, delivery.startLongitude),
          startedAt: delivery.startedAt,
          startDriverName: delivery.driver?.name ?? null,
          endPos: null,
          endedAt: null,
          endDriverName: null,
          endType: null,
          reason: null,
        };
      }
      current.endPos = point ?? toPoint(delivery.endLatitude, delivery.endLongitude);
      current.endedAt = attempt.createdAt;
      current.endDriverName =
        attempt.driver?.name ?? delivery.driver?.name ?? current.startDriverName ?? null;
      current.endType = 'DELIVERED';
      cycles.push(current);
      current = null;
    }
  }

  if (current) {
    cycles.push(current);
  }

  const deliveryStartPos = toPoint(delivery.startLatitude, delivery.startLongitude);
  const deliveryEndPos =
    delivery.status === 'DELIVERED' ? toPoint(delivery.endLatitude, delivery.endLongitude) : null;

  if (cycles.length === 0) {
    if (deliveryStartPos || deliveryEndPos || delivery.startedAt) {
      cycles.push({
        index: 1,
        startPos: deliveryStartPos,
        startedAt: delivery.startedAt,
        startDriverName: delivery.driver?.name ?? null,
        endPos: deliveryEndPos,
        endedAt: delivery.finishedAt,
        endDriverName: delivery.driver?.name ?? null,
        endType: delivery.status === 'DELIVERED' ? 'DELIVERED' : null,
        reason: null,
      });
    }
  } else {
    const last = cycles[cycles.length - 1];

    if (last.endType === null && !last.startPos && deliveryStartPos) {
      last.startPos = deliveryStartPos;
    }

    if (delivery.status === 'DELIVERED' && last.endType !== 'DELIVERED') {
      if (last.endType === null) {
        last.endPos = last.endPos ?? deliveryEndPos;
        last.endedAt = last.endedAt ?? delivery.finishedAt;
        last.endDriverName = last.endDriverName ?? delivery.driver?.name ?? null;
        last.endType = 'DELIVERED';
      } else if (deliveryStartPos || deliveryEndPos) {
        cycles.push({
          index: cycles.length + 1,
          startPos: deliveryStartPos,
          startedAt: delivery.startedAt,
          startDriverName: delivery.driver?.name ?? null,
          endPos: deliveryEndPos,
          endedAt: delivery.finishedAt,
          endDriverName: delivery.driver?.name ?? null,
          endType: 'DELIVERED',
          reason: null,
        });
      }
    } else if (
      delivery.status === 'IN_TRANSIT' &&
      delivery.startedAt &&
      last.endType !== null &&
      deliveryStartPos
    ) {
      cycles.push({
        index: cycles.length + 1,
        startPos: deliveryStartPos,
        startedAt: delivery.startedAt,
        startDriverName: delivery.driver?.name ?? null,
        endPos: null,
        endedAt: null,
        endDriverName: null,
        endType: null,
        reason: null,
      });
    }
  }

  return cycles.map((c, idx) => ({ ...c, index: idx + 1 }));
};

function MapAutoFocus({
  focusKey,
  points,
}: {
  focusKey: string | null;
  points: LatLngTuple[];
}) {
  const map = useMap();
  const lastFocusedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!focusKey || points.length === 0) {
      lastFocusedKey.current = null;
      return;
    }
    if (lastFocusedKey.current === focusKey) return;
    lastFocusedKey.current = focusKey;

    if (points.length === 1) {
      map.setView(points[0], 16, { animate: true });
      return;
    }

    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16, animate: true });
  }, [focusKey, points, map]);

  return null;
}

export function DeliveryMap({
  drivers,
  deliveries = [],
  selectedDeliveryId = null,
}: DeliveryMapProps) {
  const defaultCenter: LatLngTuple = [-24.4882, -47.8447];

  const visibleDrivers = useMemo(
    () =>
      drivers.filter((drv) => {
        if (!drv.lastLocation) return false;
        if (drv.connectionStatus === 'DESCONECTADO') return false;
        if (selectedDeliveryId && drv.currentDelivery?.id !== selectedDeliveryId) return false;
        return true;
      }),
    [drivers, selectedDeliveryId],
  );

  const renderedDeliveries = useMemo(() => {
    return deliveries
      .filter((d) => !selectedDeliveryId || d.id === selectedDeliveryId)
      .map((delivery) => {
        const cycles = extractDeliveryCycles(delivery);
        const customerPos = toPoint(delivery.customer.latitude, delivery.customer.longitude);
        const hasCyclePoints = cycles.some((c) => Boolean(c.startPos || c.endPos));
        return {
          delivery,
          cycles,
          customerPos,
          hasAnyPoint: hasCyclePoints || Boolean(customerPos),
        };
      })
      .filter((item) => item.hasAnyPoint);
  }, [deliveries, selectedDeliveryId]);

  const { focusKey, focusPoints } = useMemo(() => {
    if (!selectedDeliveryId) {
      return { focusKey: null, focusPoints: [] as LatLngTuple[] };
    }

    const pts: LatLngTuple[] = [];
    for (const item of renderedDeliveries) {
      for (const cycle of item.cycles) {
        if (cycle.startPos) pts.push(cycle.startPos);
        if (cycle.endPos) pts.push(cycle.endPos);
      }
      if (item.customerPos) pts.push(item.customerPos);
    }

    for (const drv of visibleDrivers) {
      if (drv.lastLocation) {
        pts.push([drv.lastLocation.latitude, drv.lastLocation.longitude]);
      }
    }

    const key =
      pts.length > 0
        ? `${selectedDeliveryId}:${pts.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('|')}`
        : null;

    return { focusKey: key, focusPoints: pts };
  }, [selectedDeliveryId, renderedDeliveries, visibleDrivers]);

  return (
    <div className="w-full h-full min-h-[400px] relative">
      <MapContainer
        center={defaultCenter}
        zoom={14}
        style={{ height: '100%', width: '100%', minHeight: '400px', borderRadius: '0.75rem' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapAutoFocus focusKey={focusKey} points={focusPoints} />

        {renderedDeliveries.map(({ delivery, cycles, customerPos }) => {
          const driverInRoute = visibleDrivers.find((d) => d.currentDelivery?.id === delivery.id);
          const livePos: LatLngTuple | null =
            driverInRoute && driverInRoute.lastLocation
              ? [driverInRoute.lastLocation.latitude, driverInRoute.lastLocation.longitude]
              : null;

          const hasMultipleCycles = cycles.length > 1;
          const showCustomerPin =
            Boolean(customerPos) &&
            (Boolean(selectedDeliveryId) || cycles.every((c) => !c.startPos && !c.endPos));

          return (
            <Fragment key={delivery.id}>
              {showCustomerPin && customerPos && (
                <Marker position={customerPos} icon={customerIcon}>
                  <Popup>
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-slate-700">Local do Cliente</p>
                      <p>
                        <strong>Cliente:</strong> {delivery.customer.name}
                      </p>
                      {delivery.customer.neighborhood && (
                        <p>
                          <strong>Bairro:</strong> {delivery.customer.neighborhood}
                        </p>
                      )}
                    </div>
                  </Popup>
                </Marker>
              )}

              {cycles.map((cycle, idx) => {
                const isLastCycle = idx === cycles.length - 1;
                const suffix = hasMultipleCycles ? ` #${cycle.index}` : '';
                const startIcon = createPinIcon('#1A4B9F', `INÍCIO${suffix}`);
                const postponedIcon = createPinIcon('#EA580C', `ADIADA${suffix}`);
                const endIcon = createPinIcon('#059669', `FIM${suffix}`);

                return (
                  <Fragment key={`${delivery.id}-cycle-${cycle.index}`}>
                    {cycle.startPos && (
                      <Marker position={cycle.startPos} icon={startIcon}>
                        <Popup>
                          <div className="text-xs space-y-1">
                            <p className="font-bold text-[#1A4B9F]">
                              Início da Corrida{suffix}
                            </p>
                            <p>
                              <strong>Cliente:</strong> {delivery.customer.name}
                            </p>
                            <p>
                              <strong>Motorista:</strong>{' '}
                              {cycle.startDriverName || delivery.driver?.name || '-'}
                            </p>
                            <p>
                              <strong>Iniciado às:</strong> {formatHour(cycle.startedAt)}
                            </p>
                          </div>
                        </Popup>
                      </Marker>
                    )}

                    {cycle.endPos && cycle.endType === 'POSTPONED' && (
                      <Marker position={cycle.endPos} icon={postponedIcon}>
                        <Popup>
                          <div className="text-xs space-y-1">
                            <p className="font-bold text-orange-700">
                              Entrega Adiada{suffix}
                            </p>
                            <p>
                              <strong>Cliente:</strong> {delivery.customer.name}
                            </p>
                            <p>
                              <strong>Motorista:</strong> {cycle.endDriverName || '-'}
                            </p>
                            <p>
                              <strong>Adiada às:</strong> {formatHour(cycle.endedAt)}
                            </p>
                            {cycle.reason && (
                              <p>
                                <strong>Motivo:</strong> {cycle.reason}
                              </p>
                            )}
                          </div>
                        </Popup>
                      </Marker>
                    )}

                    {cycle.endPos && cycle.endType === 'DELIVERED' && (
                      <Marker position={cycle.endPos} icon={endIcon}>
                        <Popup>
                          <div className="text-xs space-y-1">
                            <p className="font-bold text-green-700">
                              Final da Entrega{suffix}
                            </p>
                            <p>
                              <strong>Cliente:</strong> {delivery.customer.name}
                            </p>
                            <p>
                              <strong>Motorista:</strong>{' '}
                              {cycle.endDriverName || delivery.driver?.name || '-'}
                            </p>
                            <p>
                              <strong>Entregue às:</strong> {formatHour(cycle.endedAt)}
                            </p>
                          </div>
                        </Popup>
                      </Marker>
                    )}

                    {cycle.startPos && cycle.endPos && cycle.endType === 'POSTPONED' && (
                      <Polyline
                        positions={[cycle.startPos, cycle.endPos]}
                        pathOptions={{ color: '#EA580C', weight: 3, dashArray: '6, 6' }}
                      />
                    )}

                    {cycle.startPos && cycle.endPos && cycle.endType === 'DELIVERED' && (
                      <Polyline
                        positions={[cycle.startPos, cycle.endPos]}
                        pathOptions={{ color: '#059669', weight: 4 }}
                      />
                    )}

                    {isLastCycle &&
                      cycle.endType === null &&
                      cycle.startPos &&
                      livePos &&
                      delivery.status === 'IN_TRANSIT' && (
                        <Polyline
                          positions={[cycle.startPos, livePos]}
                          pathOptions={{ color: '#E65100', weight: 3, dashArray: '6, 6' }}
                        />
                      )}
                  </Fragment>
                );
              })}
            </Fragment>
          );
        })}

        {visibleDrivers.map((driver) => {
          if (!driver.lastLocation) return null;
          const pos: LatLngTuple = [
            driver.lastLocation.latitude,
            driver.lastLocation.longitude,
          ];

          const isLost = driver.connectionStatus === 'SINAL_PERDIDO';
          const firstName = driver.name.split(' ')[0].toUpperCase();
          const pinIcon = isLost
            ? createPinIcon('#D97706', `⚠️ LOCALIZAÇÃO PERDIDA (${firstName})`)
            : createPinIcon('#E65100', `🛵 ${firstName}`);

          return (
            <Marker key={`driver-${driver.id}`} position={pos} icon={pinIcon}>
              <Popup>
                <div className="text-xs space-y-1">
                  <p className={`font-bold ${isLost ? 'text-amber-600' : 'text-[#E65100]'}`}>
                    {isLost ? 'Localização perdida aqui!' : 'Posição Atual do Motorista'}
                  </p>
                  <p>
                    <strong>Motorista:</strong> {driver.name}
                  </p>
                  <p>
                    <strong>Status:</strong>{' '}
                    {driver.status === 'EM_ROTA'
                      ? 'Em rota de entrega'
                      : driver.status === 'VOLTANDO'
                        ? 'Fora do mercado, voltando'
                        : driver.status === 'NO_MERCADO'
                          ? 'No mercado'
                          : 'Sem posição'}
                  </p>
                  {driver.currentDelivery && (
                    <p>
                      <strong>Entrega atual:</strong> {driver.currentDelivery.customer.name} (
                      {driver.currentDelivery.customer.neighborhood})
                    </p>
                  )}
                  <p>
                    <strong>Última atualização:</strong> {formatHour(driver.lastLocation.at)}
                  </p>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur px-3 py-2 rounded-lg shadow border border-gray-100 flex flex-wrap items-center gap-4 text-[11px] font-semibold text-gray-700">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#1A4B9F] inline-block"></span>
          Início da corrida
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C] inline-block"></span>
          Adiada
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#E65100] inline-block"></span>
          Motorista Online
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#D97706] inline-block"></span>
          Localização perdida
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#059669] inline-block"></span>
          Final da entrega
        </div>
      </div>
    </div>
  );
}
