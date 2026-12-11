import { useEffect, useState } from 'react';
import axios from 'axios';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Car,
  CheckCircle2,
  Circle,
  FileText,
  Loader2,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Store,
  Timer,
  Truck,
} from 'lucide-react';
import { PaymentPanel } from '../../components/ui/PaymentBadges';
import type { PaymentInfo } from '../../components/ui/PaymentBadges';
import type { DeliveryVehicle, HistoryFilters, OrderOrigin } from './index';
import { MarketBadge } from '../../components/ui/MarketBadge';

interface DeliveryAttempt {
  id: string;
  action: string;
  reason: string;
  photoUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  createdAt: string;
  driver?: { id: string; name: string } | null;
}

interface DetailDelivery extends PaymentInfo {
  id: string;
  status: string;
  origin?: OrderOrigin;
  createdAt: string;
  assignedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  boxCount?: number;
  description?: string | null;
  cancelReason?: string | null;
  canceledAt?: string | null;
  startLatitude?: number | null;
  startLongitude?: number | null;
  endLatitude?: number | null;
  endLongitude?: number | null;
  attempts?: DeliveryAttempt[];
  customer: {
    name: string;
    phone?: string | null;
    street?: string | null;
    number?: string | null;
    neighborhood?: string;
    reference?: string | null;
  };
  driver: { id: string; name: string } | null;
  vehicle?: DeliveryVehicle | null;
  market?: { id: string; name: string } | null;
}

interface DetailLocationState {
  from?: string;
  filters?: HistoryFilters;
  dashboardFilters?: HistoryFilters | null;
}

interface TimelineStep {
  key: string;
  title: string;
  at: string | null;
  note: string | null;
  done: boolean;
  variant?: 'default' | 'warning' | 'danger' | 'reassign';
  coords?: { latitude: number; longitude: number } | null;
}

const getOrderOrigin = (origin?: OrderOrigin): OrderOrigin =>
  origin === 'DELIVERY' ? 'DELIVERY' : 'STORE';

const formatClockWithSeconds = (iso: string) =>
  new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

const formatFullDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

const formatSpan = (fromIso: string, toIso: string) => {
  const ms = Math.max(0, new Date(toIso).getTime() - new Date(fromIso).getTime());
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'menos de 1 min';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
};

const hasPoint = (lat?: number | null, lng?: number | null) =>
  typeof lat === 'number' && typeof lng === 'number';

const toCoords = (lat?: number | null, lng?: number | null) =>
  hasPoint(lat, lng) ? { latitude: lat as number, longitude: lng as number } : null;

const getStatusBadge = (delivery: DetailDelivery) => {
  if (delivery.status === 'CANCELED') {
    return { label: 'Cancelada', cls: 'bg-red-50 text-red-700 border border-red-200' };
  }
  if (delivery.status === 'POSTPONED') {
    return { label: 'Adiada', cls: 'bg-orange-50 text-orange-800 border border-orange-200' };
  }
  if (delivery.status === 'DELIVERED') {
    return { label: 'Entregue', cls: 'bg-green-50 text-green-700 border border-green-200' };
  }
  if (delivery.status === 'IN_TRANSIT' && delivery.startedAt) {
    return { label: 'Em rota', cls: 'bg-[#1A4B9F] text-white' };
  }
  if (delivery.status === 'IN_TRANSIT') {
    return {
      label: 'Aguardando saída',
      cls: 'bg-[#FFF3E0] text-[#E65100] border border-[#FFE0B2]',
    };
  }
  return { label: 'Pendente', cls: 'bg-gray-100 text-gray-600 border border-gray-200' };
};

const LIFECYCLE_ACTIONS = new Set([
  'ASSIGNED',
  'REASSIGNED',
  'UNASSIGNED',
  'STARTED',
  'DELIVERED',
]);

const buildTimeline = (delivery: DetailDelivery): TimelineStep[] => {
  const {
    createdAt,
    assignedAt,
    startedAt,
    finishedAt,
    canceledAt,
    cancelReason,
    driver,
    status,
    attempts,
  } = delivery;

  const orderedAttempts = [...(attempts ?? [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  const hasRichLifecycle = orderedAttempts.some((a) => LIFECYCLE_ACTIONS.has(a.action));

  if (hasRichLifecycle) {
    const steps: TimelineStep[] = [
      {
        key: 'created',
        title: 'Pedido registrado no caixa',
        at: createdAt,
        note: null,
        done: true,
      },
    ];

    let lastTimestamp = createdAt;
    let postponeCount = 0;

    orderedAttempts.forEach((event) => {
      const span = formatSpan(lastTimestamp, event.createdAt);
      const eventCoords = toCoords(event.latitude, event.longitude);

      if (event.action === 'ASSIGNED') {
        steps.push({
          key: `event-${event.id}`,
          title:
            event.reason ||
            (event.driver ? `Atribuída ao motorista ${event.driver.name}` : 'Motorista atribuído'),
          at: event.createdAt,
          note: `Esperou ${span} no caixa`,
          done: true,
          coords: eventCoords,
        });
        lastTimestamp = event.createdAt;
      } else if (event.action === 'REASSIGNED') {
        steps.push({
          key: `event-${event.id}`,
          title: event.driver
            ? `Reatribuída para o motorista ${event.driver.name}`
            : 'Reatribuída para outro motorista',
          at: event.createdAt,
          note: `${event.reason} · ${span} após a etapa anterior`,
          done: true,
          variant: 'reassign',
          coords: eventCoords,
        });
        lastTimestamp = event.createdAt;
      } else if (event.action === 'UNASSIGNED') {
        steps.push({
          key: `event-${event.id}`,
          title: event.reason || 'Motorista removido da entrega',
          at: event.createdAt,
          note: 'Entrega voltou a aguardar motorista',
          done: true,
          variant: 'warning',
        });
        lastTimestamp = event.createdAt;
      } else if (event.action === 'STARTED') {
        steps.push({
          key: `event-${event.id}`,
          title: event.driver
            ? `Motorista ${event.driver.name} iniciou a entrega`
            : 'Motorista iniciou a entrega',
          at: event.createdAt,
          note: `Saiu ${span} após a atribuição`,
          done: true,
          coords: eventCoords,
        });
        lastTimestamp = event.createdAt;
      } else if (event.action === 'POSTPONED') {
        postponeCount += 1;
        steps.push({
          key: `event-${event.id}`,
          title: `Tentativa #${postponeCount} adiada${event.driver ? ` por ${event.driver.name}` : ''}`,
          at: event.createdAt,
          note: `Motivo: ${event.reason} · ${span} em tentativa`,
          done: true,
          variant: 'warning',
          coords: eventCoords,
        });
        lastTimestamp = event.createdAt;
      } else if (event.action === 'DELIVERED') {
        steps.push({
          key: `event-${event.id}`,
          title: event.driver
            ? `Entrega concluída por ${event.driver.name}`
            : 'Entrega concluída',
          at: event.createdAt,
          note: `${span} em rota`,
          done: true,
          coords: eventCoords,
        });
        lastTimestamp = event.createdAt;
      } else if (event.action === 'CANCELED') {
        steps.push({
          key: `event-${event.id}`,
          title: 'Entrega cancelada',
          at: event.createdAt,
          note: `Motivo: ${event.reason}`,
          done: true,
          variant: 'danger',
        });
        lastTimestamp = event.createdAt;
      }
    });

    if (status === 'CANCELED') {
      if (!orderedAttempts.some((a) => a.action === 'CANCELED')) {
        steps.push({
          key: 'canceled',
          title: 'Entrega cancelada',
          at: canceledAt ?? null,
          note: cancelReason ? `Motivo: ${cancelReason}` : 'Motivo não informado',
          done: true,
          variant: 'danger',
        });
      }
      return steps;
    }

    if (status === 'PENDING' && !driver) {
      steps.push({
        key: 'pending-driver',
        title: 'Aguardando atribuição de motorista e veículo',
        at: null,
        note: null,
        done: false,
      });
    }

    if (status === 'POSTPONED') {
      steps.push({
        key: 'pending-reassign',
        title: driver
          ? `Aguardando nova saída (${driver.name}) ou reatribuição`
          : 'Aguardando reatribuição de motorista e veículo',
        at: null,
        note: null,
        done: false,
      });
    }

    if (status === 'IN_TRANSIT' && !startedAt) {
      steps.push({
        key: 'pending-start',
        title: driver
          ? `Aguardando motorista ${driver.name} iniciar a entrega`
          : 'Aguardando motorista iniciar a entrega',
        at: null,
        note: null,
        done: false,
      });
    }

    if (status !== 'DELIVERED') {
      steps.push({
        key: 'pending-finish',
        title: 'Entrega concluída',
        at: null,
        note: null,
        done: false,
      });
    }

    return steps;
  }

  const postponeAttempts = orderedAttempts.filter((a) => a.action === 'POSTPONED');
  const firstAttemptDriver = postponeAttempts[0]?.driver ?? null;
  const wasReassignedLegacy =
    Boolean(firstAttemptDriver && driver && firstAttemptDriver.id !== driver.id);

  let assignedNote: string | null = 'Ainda sem motorista';
  if (driver && assignedAt) assignedNote = `Esperou ${formatSpan(createdAt, assignedAt)} no caixa`;
  else if (driver) assignedNote = 'Horário da atribuição não registrado';

  const steps: TimelineStep[] = [
    {
      key: 'created',
      title: 'Pedido registrado no caixa',
      at: createdAt,
      note: null,
      done: true,
    },
  ];

  if (wasReassignedLegacy && firstAttemptDriver) {
    steps.push({
      key: 'first-driver',
      title: `Primeira tentativa com motorista ${firstAttemptDriver.name}`,
      at: null,
      note: null,
      done: true,
    });
  } else {
    steps.push({
      key: 'assigned',
      title: driver ? `Atribuída ao motorista ${driver.name}` : 'Ainda sem motorista',
      at: driver ? assignedAt : null,
      note: assignedNote,
      done: Boolean(driver),
    });
  }

  postponeAttempts.forEach((attempt, index) => {
    steps.push({
      key: `attempt-${attempt.id}`,
      title: `Tentativa #${index + 1} adiada${attempt.driver ? ` por ${attempt.driver.name}` : ''}`,
      at: attempt.createdAt,
      note: `Motivo: ${attempt.reason}`,
      done: true,
      variant: 'warning',
      coords: toCoords(attempt.latitude, attempt.longitude),
    });
  });

  if (wasReassignedLegacy && driver) {
    steps.push({
      key: 'reassigned-legacy',
      title: `Reatribuída para o motorista ${driver.name}`,
      at: assignedAt,
      note: firstAttemptDriver ? `Anterior: ${firstAttemptDriver.name}` : null,
      done: true,
      variant: 'reassign',
    });
  }

  if (status === 'CANCELED') {
    steps.push({
      key: 'canceled',
      title: 'Entrega cancelada',
      at: canceledAt ?? null,
      note: cancelReason ? `Motivo: ${cancelReason}` : 'Motivo não informado',
      done: true,
      variant: 'danger',
    });
    return steps;
  }

  steps.push({
    key: 'started',
    title: driver ? `Motorista ${driver.name} iniciou a entrega` : 'Motorista iniciou a entrega',
    at: startedAt,
    note:
      startedAt && assignedAt ? `Saiu ${formatSpan(assignedAt, startedAt)} após a atribuição` : null,
    done: Boolean(startedAt),
    coords: toCoords(delivery.startLatitude, delivery.startLongitude),
  });

  steps.push({
    key: 'finished',
    title: driver ? `Entrega concluída por ${driver.name}` : 'Entrega concluída',
    at: finishedAt,
    note: finishedAt && startedAt ? `${formatSpan(startedAt, finishedAt)} em rota` : null,
    done: Boolean(finishedAt),
    coords: toCoords(delivery.endLatitude, delivery.endLongitude),
  });

  return steps;
};

export function DeliveryDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as DetailLocationState | null;

  const [delivery, setDelivery] = useState<DetailDelivery | null>(null);
  const [loading, setLoading] = useState(Boolean(id));

  const API_URL = import.meta.env.VITE_API_URL;

  useEffect(() => {
    if (!id) return;

    let active = true;
    let fetching = false;
    let isTerminal = false;

    const loadDelivery = async () => {
      if (fetching || isTerminal) return;
      fetching = true;

      try {
        const response = await axios.get(`${API_URL}/deliveries/${id}`);
        if (active) {
          setDelivery(response.data);
          isTerminal =
            response.data?.status === 'DELIVERED' || response.data?.status === 'CANCELED';
        }
      } catch {
        try {
          const response = await axios.get(`${API_URL}/deliveries`);
          const list: DetailDelivery[] = Array.isArray(response.data) ? response.data : [];
          const found = list.find((d) => d.id === id) ?? null;
          if (active) {
            setDelivery(found);
            isTerminal = found?.status === 'DELIVERED' || found?.status === 'CANCELED';
          }
        } catch (error) {
          console.error(error);
        }
      } finally {
        fetching = false;
        if (active) setLoading(false);
      }
    };

    void loadDelivery();

    const interval = setInterval(() => {
      if (!document.hidden && !isTerminal) {
        void loadDelivery();
      }
    }, 12000);

    const handleVisibilityChange = () => {
      if (!document.hidden && !isTerminal) {
        void loadDelivery();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [API_URL, id]);

  const handleBack = () => {
    if (state?.from === 'history') {
      navigate('/admin', {
        state: {
          openHistory: true,
          filters: state.filters,
          dashboardFilters: state.dashboardFilters ?? null,
        },
      });
    } else if (state?.from === 'dashboard' && state.dashboardFilters) {
      navigate('/admin', { state: { dashboardFilters: state.dashboardFilters } });
    } else {
      navigate('/admin');
    }
  };

  const backButton = (
    <button
      type="button"
      onClick={handleBack}
      className="flex items-center gap-1.5 text-xs font-semibold text-[#1A4B9F] bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-full transition-colors w-fit"
    >
      <ArrowLeft size={14} /> Voltar
    </button>
  );

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center h-full">
        <Loader2 className="animate-spin text-[#1A4B9F]" size={40} />
      </div>
    );
  }

  if (!delivery) {
    return (
      <div className="max-w-3xl mx-auto flex flex-col gap-4">
        {backButton}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center text-gray-500 text-sm">
          Entrega não encontrada.
        </div>
      </div>
    );
  }

  const badge = getStatusBadge(delivery);
  const deliveryOrigin = getOrderOrigin(delivery.origin);
  const steps = buildTimeline(delivery);
  const customer = delivery.customer;
  const address = [customer.street, customer.number].filter(Boolean).join(', ');
  const showStartPoint = hasPoint(delivery.startLatitude, delivery.startLongitude);
  const showEndPoint = hasPoint(delivery.endLatitude, delivery.endLongitude);
  const postponeAttempts = (delivery.attempts ?? []).filter((a) => a.action === 'POSTPONED');

  return (
    <div className="max-w-3xl w-full mx-auto flex flex-col gap-5 pb-8">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {backButton}
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 font-bold px-3 py-1.5 rounded-full text-xs border ${
              deliveryOrigin === 'DELIVERY'
                ? 'bg-purple-50 text-purple-700 border-purple-200'
                : 'bg-teal-50 text-teal-700 border-teal-200'
            }`}
          >
            {deliveryOrigin === 'DELIVERY' ? (
              <>
                <Truck size={13} /> Delivery
              </>
            ) : (
              <>
                <Store size={13} /> Loja
              </>
            )}
          </span>
          <span className={`font-bold px-3 py-1.5 rounded-full text-xs ${badge.cls}`}>
            {badge.label}
          </span>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex flex-col gap-1.5">
            <h2 className="text-lg font-bold text-[#1A4B9F] uppercase">{customer.name}</h2>
            <MarketBadge name={delivery.market?.name} className="w-fit" />
          </div>
          <span className="text-[10px] text-gray-400"># {delivery.id.substring(0, 5)}</span>
        </div>

        <div className="space-y-2 text-sm text-gray-700">
          <p className="flex items-start gap-2">
            <MapPin size={16} className="text-[#E53E3E] mt-0.5 flex-shrink-0" />
            <span>
              {address || '—'}
              {customer.neighborhood && (
                <span className="text-gray-500"> — {customer.neighborhood}</span>
              )}
            </span>
          </p>
          {customer.reference && (
            <p className="text-xs text-gray-500 pl-6">Referência: {customer.reference}</p>
          )}
          <p className="flex items-center gap-2">
            <Phone size={16} className="text-gray-400 flex-shrink-0" />
            {customer.phone ? (
              <a
                href={`tel:${customer.phone.replace(/\D/g, '')}`}
                className="text-[#1A4B9F] font-semibold hover:underline"
              >
                {customer.phone}
              </a>
            ) : (
              <span className="text-gray-400">Telefone não informado</span>
            )}
          </p>
          <p className="flex items-center gap-2">
            <Truck size={16} className="text-gray-400 flex-shrink-0" />
            {delivery.driver ? (
              <span className="font-semibold">{delivery.driver.name}</span>
            ) : (
              <span className="text-[#E65100] font-semibold">Sem motorista</span>
            )}
          </p>
          <p className="flex items-center gap-2">
            <Car size={16} className="text-gray-400 flex-shrink-0" />
            {delivery.vehicle ? (
              <span className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold">{delivery.vehicle.name}</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 tracking-wider">
                  {delivery.vehicle.plate}
                </span>
              </span>
            ) : (
              <span className="text-gray-400">Sem veículo</span>
            )}
          </p>
          <p className="flex items-center gap-2">
            <Package size={16} className="text-gray-400 flex-shrink-0" />
            {delivery.boxCount ?? 1} vol.
          </p>
          {delivery.status === 'CANCELED' && (
            <div className="bg-red-50 border border-red-100 p-3 rounded-lg mt-2 text-xs text-red-700 font-medium">
              Entrega cancelada
              {delivery.canceledAt
                ? ` às ${new Date(delivery.canceledAt).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : ''}
              {delivery.cancelReason ? ` — ${delivery.cancelReason}` : ''}
            </div>
          )}
          {delivery.description && (
            <div className="bg-gray-50 border border-gray-100 p-3 rounded-lg mt-2">
              <p className="text-xs text-gray-600 font-medium flex items-start gap-1.5">
                <FileText size={13} className="mt-0.5 flex-shrink-0" />
                <span>
                  <span className="font-bold">Obs:</span> {delivery.description}
                </span>
              </p>
            </div>
          )}
        </div>
      </div>

      {postponeAttempts.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-orange-200 p-5">
          <h3 className="text-xs font-bold text-orange-800 uppercase tracking-wider mb-4 flex items-center gap-1.5">
            <AlertTriangle size={14} /> Tentativas adiadas ({postponeAttempts.length})
          </h3>
          <div className="space-y-3">
            {postponeAttempts.map((attempt, idx) => {
              const hasAttemptPoint = hasPoint(attempt.latitude, attempt.longitude);
              return (
                <div
                  key={attempt.id}
                  className="rounded-xl border border-orange-200 bg-orange-50/70 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800">
                      Tentativa #{postponeAttempts.length - idx} adiada pelo motorista
                    </span>
                    <span className="text-xs text-gray-500 font-semibold">
                      {formatClockWithSeconds(attempt.createdAt)} ·{' '}
                      {formatFullDate(attempt.createdAt)}
                    </span>
                  </div>

                  <p className="text-sm font-semibold text-gray-800">
                    Motivo: <span className="font-normal">{attempt.reason}</span>
                  </p>

                  {attempt.driver && (
                    <p className="text-xs text-gray-600">
                      Motorista: <span className="font-semibold">{attempt.driver.name}</span>
                    </p>
                  )}

                  {attempt.photoUrl && (
                    <div className="pt-1">
                      <a
                        href={attempt.photoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-fit"
                      >
                        <img
                          src={attempt.photoUrl}
                          alt="Foto registrada no local"
                          className="max-h-56 rounded-lg border border-gray-200 object-cover hover:opacity-95 transition-opacity"
                        />
                      </a>
                      <span className="text-[11px] text-gray-500">
                        Clique na imagem para abrir em tamanho real
                      </span>
                    </div>
                  )}

                  {hasAttemptPoint && (
                    <a
                      href={`https://www.google.com/maps?q=${attempt.latitude},${attempt.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A4B9F] bg-white border border-blue-200 hover:bg-blue-50 px-3 py-1 rounded-full transition-colors"
                    >
                      <MapPin size={12} /> Ver local da tentativa no mapa
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <PaymentPanel delivery={delivery} />

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
        <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
          <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
            Histórico completo do processo
          </h3>
          {delivery.finishedAt && (
            <span className="flex items-center gap-1.5 text-xs font-bold text-green-700 bg-green-50 border border-green-200 px-3 py-1 rounded-full">
              <Timer size={12} /> Tempo total: {formatSpan(delivery.createdAt, delivery.finishedAt)}
            </span>
          )}
        </div>

        <ol>
          {steps.map((step, index) => (
            <li key={step.key} className="relative pl-10 pb-6 last:pb-0">
              {index < steps.length - 1 && (
                <span
                  className={`absolute left-[13px] top-7 bottom-0 w-0.5 ${
                    step.variant === 'danger'
                      ? 'bg-red-200'
                      : step.variant === 'warning'
                        ? 'bg-orange-200'
                        : step.variant === 'reassign'
                          ? 'bg-indigo-200'
                          : step.done
                            ? 'bg-green-200'
                            : 'bg-gray-200'
                  }`}
                />
              )}
              <span className="absolute left-0 top-0">
                {step.variant === 'danger' ? (
                  <Ban size={28} className="text-[#E53E3E]" />
                ) : step.variant === 'warning' ? (
                  <AlertTriangle size={28} className="text-orange-500" />
                ) : step.variant === 'reassign' ? (
                  <div className="w-7 h-7 rounded-full bg-indigo-100 border border-indigo-300 flex items-center justify-center">
                    <RefreshCw size={15} className="text-[#1A4B9F]" />
                  </div>
                ) : step.done ? (
                  <CheckCircle2 size={28} className="text-green-600" />
                ) : (
                  <Circle size={28} className="text-gray-300" />
                )}
              </span>
              <p
                className={`text-sm font-bold ${
                  step.variant === 'danger'
                    ? 'text-red-700'
                    : step.variant === 'warning'
                      ? 'text-orange-800'
                      : step.variant === 'reassign'
                        ? 'text-[#1A4B9F]'
                        : step.done
                          ? 'text-gray-800'
                          : 'text-gray-400'
                }`}
              >
                {step.title}
              </p>
              {step.at ? (
                <p className="text-xs text-gray-600 font-semibold mt-0.5">
                  {formatClockWithSeconds(step.at)} · {formatFullDate(step.at)}
                </p>
              ) : (
                !step.done && <p className="text-xs text-gray-400 mt-0.5">Aguardando</p>
              )}
              {step.note && (
                <p
                  className={`text-xs mt-0.5 ${
                    step.variant === 'danger'
                      ? 'text-red-600 font-medium'
                      : step.variant === 'warning'
                        ? 'text-orange-700 font-medium'
                        : step.variant === 'reassign'
                          ? 'text-indigo-700 font-medium'
                          : 'text-gray-500'
                  }`}
                >
                  {step.note}
                </p>
              )}
              {step.coords && (
                <a
                  href={`https://www.google.com/maps?q=${step.coords.latitude},${step.coords.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1A4B9F] hover:underline mt-1"
                >
                  <MapPin size={11} /> Ver localização desta etapa
                </a>
              )}
            </li>
          ))}
        </ol>

        {(showStartPoint || showEndPoint) && (
          <div className="flex gap-2 flex-wrap mt-5 pt-4 border-t border-gray-100">
            {showStartPoint && (
              <a
                href={`https://www.google.com/maps?q=${delivery.startLatitude},${delivery.startLongitude}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#1A4B9F] bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-full transition-colors"
              >
                <MapPin size={12} /> Último ponto de saída
              </a>
            )}
            {showEndPoint && (
              <a
                href={`https://www.google.com/maps?q=${delivery.endLatitude},${delivery.endLongitude}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 text-xs font-semibold text-green-700 bg-green-50 hover:bg-green-100 px-3 py-1.5 rounded-full transition-colors"
              >
                <MapPin size={12} /> Ponto de entrega
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
