import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import axios from 'axios';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Package,
  CheckCircle2,
  Clock,
  Hourglass,
  Route,
  Circle,
  Loader2,
  WifiOff,
  AlertTriangle,
  Users,
  UserPlus,
  X,
  Trash2,
  Shield,
  Calendar,
  Search,
  MapPin,
  ChevronRight,
  Store,
  Pencil,
  Crosshair,
  User,
  Sprout,
  Truck,
  RefreshCw,
  Car,
} from 'lucide-react';
import { DeliveryMap } from '../../components/ui/DeliveryMap';
import { PaymentChips } from '../../components/ui/PaymentBadges';
import { formatBRL } from '../../utils/money';
import { MarketBadge } from '../../components/ui/MarketBadge';
import { getRoleLabel } from '../../utils/auth';

export type OrderOrigin = 'STORE' | 'DELIVERY';

export interface DeliveryVehicle {
  id: string;
  name: string;
  plate: string;
}

export interface AdminVehicle extends DeliveryVehicle {
  active: boolean;
  createdAt?: string;
  _count?: { deliveries: number };
}

export interface DashboardDeliveryAttempt {
  id: string;
  action: string;
  reason: string;
  createdAt: string;
  driver?: { id: string; name: string } | null;
}

export interface DashboardDelivery {
  id: string;
  status: string;
  origin?: OrderOrigin;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  assignedAt: string | null;
  startLatitude: number | null;
  startLongitude: number | null;
  endLatitude: number | null;
  endLongitude: number | null;
  driverId: string | null;
  vehicleId?: string | null;
  customer: { name: string; neighborhood: string; street?: string; number?: string };
  driver: { id: string; name: string } | null;
  vehicle?: DeliveryVehicle | null;
  attempts?: DashboardDeliveryAttempt[];
  isPaid?: boolean;
  amount?: number | null;
  paymentMethod?: string;
  changeFor?: number | null;
  boxCount?: number;
  description?: string | null;
  tripId?: string | null;
  cancelReason?: string | null;
  marketId?: string | null;
  market?: { id: string; name: string } | null;
}

export interface DashboardTrip {
  id: string;
  driverId: string;
  leftAt: string;
  returnedAt: string | null;
  estimated: boolean;
  marketId?: string | null;
}

export interface TripView {
  id: string;
  numero: number;
  dataReferencia: string;
  primeiraSaida: string | null;
  retornoBase: string | null;
  aindaFora: boolean;
  qtdEntregas: number;
  tempoForaMercado: number;
  estimado: boolean;
  aguardandoSaida: boolean;
  entregas: DashboardDelivery[];
}

export interface HistoryFilters {
  startDate: string;
  endDate: string;
  driver: string;
  status: string;
  origin: 'ALL' | OrderOrigin;
  search: string;
}

export interface DashboardDriver {
  id: string;
  name: string;
  status: 'EM_ROTA' | 'VOLTANDO' | 'NO_MERCADO' | 'INDEFINIDO';
  queuedCount?: number;
  openTripLeftAt?: string | null;
  connectionStatus: 'ONLINE' | 'SINAL_PERDIDO' | 'DESCONECTADO';
  currentDelivery: DashboardDelivery | null;
  currentMarket?: { id: string; name: string | null } | null;
  lastLocation: { latitude: number; longitude: number; at: string | null } | null;
}

export interface Market {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  active: boolean;
  _count?: { users: number; customers: number; deliveries: number };
}

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  marketId?: string | null;
  market?: { id: string; name: string } | null;
}

interface AdminCustomer {
  id: string;
  name: string;
  phone?: string | null;
  street?: string | null;
  number?: string | null;
  neighborhood?: string | null;
  reference?: string | null;
  isRural?: boolean;
  marketId?: string | null;
  market?: { id: string; name: string } | null;
  _count?: { deliveries?: number };
}

interface MarketForm {
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  radiusMeters: string;
}

interface VehicleForm {
  name: string;
  plate: string;
}

interface CustomerEditForm {
  name: string;
  phone: string;
  neighborhood: string;
  street: string;
  number: string;
  reference: string;
  isRural: boolean;
  marketId: string;
}

const emptyMarketForm = (): MarketForm => ({
  name: '',
  address: '',
  latitude: '',
  longitude: '',
  radiusMeters: '50',
});

const emptyVehicleForm = (): VehicleForm => ({
  name: '',
  plate: '',
});

const emptyUserForm = () => ({ name: '', email: '', password: '', role: 'MOTORISTA', marketId: '' });

const emptyCustomerEditForm = (): CustomerEditForm => ({
  name: '',
  phone: '',
  neighborhood: '',
  street: '',
  number: '',
  reference: '',
  isRural: false,
  marketId: '',
});

const MARKET_KEY = '@PrecoBom:adminMarket';

interface DashboardData {
  metrics: {
    totalToday: number;
    completed: number;
    pending: number;
    canceled?: number;
    storeCount?: number;
    deliveryCount?: number;
    avgIdleTime: number;
    avgRouteTime: number;
  };
  drivers: Array<DashboardDriver>;
  history: Array<DashboardDelivery>;
  trips?: Array<DashboardTrip>;
}

const getOrderOrigin = (origin?: OrderOrigin): OrderOrigin =>
  origin === 'DELIVERY' ? 'DELIVERY' : 'STORE';

const getProcessSummary = (attempts?: DashboardDeliveryAttempt[]) => {
  const list = attempts ?? [];
  const postpones = list.filter((a) => a.action === 'POSTPONED');
  const reassignments = list.filter((a) => a.action === 'REASSIGNED');
  return {
    postponeCount: postpones.length,
    wasReassigned: reassignments.length > 0,
    lastReassignmentReason: reassignments[reassignments.length - 1]?.reason ?? null,
    lastPostponeReason: postpones[postpones.length - 1]?.reason ?? null,
  };
};

const getErrorMessage = (error: unknown, fallback: string) => {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || fallback;
  }
  return fallback;
};

const isSameDay = (isoString: string, nowMs: number) =>
  new Date(isoString).toDateString() === new Date(nowMs).toDateString();

const formatShortDate = (isoString: string) =>
  new Date(isoString).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

const formatInputDateLabel = (ymd: string) => {
  if (!ymd) return '-';
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatTime = (isoString?: string | null) => {
  if (!isoString) return '-';
  return new Date(isoString).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

const formatTimeWithDate = (isoString?: string | null, nowMs?: number) => {
  if (!isoString) return '-';
  const time = formatTime(isoString);
  if (nowMs && !isSameDay(isoString, nowMs)) {
    return `${formatShortDate(isoString)} · ${time}`;
  }
  return time;
};

const formatDate = (isoString: string) => {
  return new Date(isoString).toLocaleDateString('pt-BR');
};

const formatDuration = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
};

const calcMinutesNumber = (start?: string | null, end?: string | null | number) => {
  if (!start) return 0;
  const endTime = end ? (typeof end === 'number' ? end : new Date(end).getTime()) : Date.now();
  const diff = endTime - new Date(start).getTime();
  return Math.max(0, Math.round(diff / 60000));
};

const getAvatarColor = (name: string) => {
  const colors = ['bg-[#1A4B9F]', 'bg-[#E65100]', 'bg-green-600', 'bg-purple-600'];
  return colors[name.charCodeAt(0) % colors.length];
};

const toInputDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const defaultHistoryFilters = (): HistoryFilters => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 7);
  return {
    startDate: toInputDate(start),
    endDate: toInputDate(end),
    driver: 'ALL',
    status: 'ALL',
    origin: 'ALL',
    search: '',
  };
};

const statusLabelMap: Record<string, string> = {
  ALL: 'Todas',
  PENDING: 'Pendentes',
  IN_TRANSIT: 'Em andamento',
  POSTPONED: 'Adiadas',
  DELIVERED: 'Entregues',
  CANCELED: 'Canceladas',
};

const originLabelMap: Record<'ALL' | OrderOrigin, string> = {
  ALL: 'Todas',
  STORE: 'Loja',
  DELIVERY: 'Delivery',
};

const roleToFormValue = (role: string) => {
  if (role === 'CASHIER' || role === 'CAIXA') return 'CAIXA';
  if (role === 'DRIVER' || role === 'MOTORISTA') return 'MOTORISTA';
  return 'ADMIN';
};

const normalizeUserRole = (role: string) => {
  if (role === 'CASHIER' || role === 'CAIXA') return 'CASHIER';
  if (role === 'DRIVER' || role === 'MOTORISTA') return 'DRIVER';
  return 'ADMIN';
};

function OriginBadge({ origin }: { origin?: OrderOrigin }) {
  const resolved = getOrderOrigin(origin);
  if (resolved === 'DELIVERY') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
        <Truck size={10} /> Delivery
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
      <Store size={10} /> Loja
    </span>
  );
}

function VehicleBadge({ vehicle }: { vehicle?: DeliveryVehicle | null }) {
  if (!vehicle) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
      <Car size={10} /> {vehicle.name} · {vehicle.plate}
    </span>
  );
}

interface AdminLocationState {
  openHistory?: boolean;
  filters?: HistoryFilters;
  dashboardFilters?: HistoryFilters | null;
}

export function Admin() {
  const navigate = useNavigate();
  const location = useLocation();
  const initialLocationState = location.state as AdminLocationState | null;
  const restoredState = useRef(initialLocationState);

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const [showUserModal, setShowUserModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(() => Boolean(initialLocationState?.openHistory));
  const [showCustomerModal, setShowCustomerModal] = useState(false);

  const [vehicles, setVehicles] = useState<AdminVehicle[]>([]);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [vehicleForm, setVehicleForm] = useState<VehicleForm>(emptyVehicleForm());
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [loadingVehicle, setLoadingVehicle] = useState(false);
  const [loadingVehiclesList, setLoadingVehiclesList] = useState(false);
  const [vehicleSearch, setVehicleSearch] = useState('');

  const [usersList, setUsersList] = useState<AdminUser[]>([]);
  const [newUser, setNewUser] = useState(emptyUserForm());
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userFilters, setUserFilters] = useState({ search: '', role: 'ALL', marketId: 'ALL' });

  const [customersList, setCustomersList] = useState<AdminCustomer[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [deletingCustomerId, setDeletingCustomerId] = useState<string | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<AdminCustomer | null>(null);
  const [customerEditForm, setCustomerEditForm] = useState<CustomerEditForm>(emptyCustomerEditForm());
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerFilters, setCustomerFilters] = useState({ search: '', marketId: 'ALL', type: 'ALL' });

  const [markets, setMarkets] = useState<Market[]>([]);
  const [selectedMarket, setSelectedMarket] = useState<string>(() => localStorage.getItem(MARKET_KEY) || 'ALL');
  const [selectedOrigin, setSelectedOrigin] = useState<'ALL' | OrderOrigin>(
    () => initialLocationState?.dashboardFilters?.origin ?? 'ALL',
  );
  const [showMarketModal, setShowMarketModal] = useState(false);
  const [marketForm, setMarketForm] = useState<MarketForm>(emptyMarketForm());
  const [editingMarketId, setEditingMarketId] = useState<string | null>(null);
  const [loadingMarket, setLoadingMarket] = useState(false);
  const [locating, setLocating] = useState(false);
  const [loadingUser, setLoadingUser] = useState(false);

  const [historyData, setHistoryData] = useState<DashboardDelivery[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(() => Boolean(initialLocationState?.openHistory));
  const [historyTouched, setHistoryTouched] = useState(false);
  const [filters, setFilters] = useState<HistoryFilters>(() => {
    const incoming = initialLocationState?.filters ?? initialLocationState?.dashboardFilters;
    return incoming ? { ...defaultHistoryFilters(), ...incoming } : defaultHistoryFilters();
  });
  const [dashboardFilters, setDashboardFilters] = useState<HistoryFilters | null>(() => {
    const incoming = initialLocationState?.dashboardFilters;
    return incoming ? { ...defaultHistoryFilters(), ...incoming } : null;
  });
  const [tripDriver, setTripDriver] = useState('ALL');

  const API_URL = import.meta.env.VITE_API_URL;
  const effectiveOrigin: 'ALL' | OrderOrigin = dashboardFilters ? dashboardFilters.origin : selectedOrigin;

  useEffect(() => {
    let active = true;
    let fetching = false;

    const loadDashboard = async () => {
      if (fetching) return;
      fetching = true;

      try {
        const params: Record<string, string> = { marketId: selectedMarket };
        if (effectiveOrigin !== 'ALL') {
          params.origin = effectiveOrigin;
        }
        if (dashboardFilters) {
          if (dashboardFilters.startDate) params.startDate = dashboardFilters.startDate;
          if (dashboardFilters.endDate) params.endDate = dashboardFilters.endDate;
          if (dashboardFilters.driver && dashboardFilters.driver !== 'ALL') {
            params.driverId = dashboardFilters.driver;
          }
          if (dashboardFilters.status && dashboardFilters.status !== 'ALL') {
            params.status = dashboardFilters.status;
          }
          if (dashboardFilters.search.trim()) {
            params.search = dashboardFilters.search.trim();
          }
        }
        const response = await axios.get(`${API_URL}/admin/dashboard`, { params });
        if (active) setData(response.data);
      } catch (error) {
        console.error('Erro ao carregar dashboard:', error);
      } finally {
        fetching = false;
        if (active) setLoading(false);
      }
    };

    void loadDashboard();

    const interval = setInterval(() => {
      if (!document.hidden) void loadDashboard();
    }, 12000);

    const clock = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 15000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        setNow(Date.now());
        void loadDashboard();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      clearInterval(interval);
      clearInterval(clock);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [API_URL, selectedMarket, dashboardFilters, effectiveOrigin]);

  const unassigned = (data?.history ?? [])
    .filter((d) => {
      if (d.driver) return false;
      if (!dashboardFilters) {
        return d.status !== 'DELIVERED' && d.status !== 'CANCELED';
      }
      return true;
    })
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const fetchMarkets = useCallback(async () => {
    try {
      const response = await axios.get(`${API_URL}/markets`);
      const list: Market[] = Array.isArray(response.data) ? response.data : [];
      setMarkets(list);
      setSelectedMarket((current) => {
        if (list.length > 0 && current !== 'ALL' && !list.some((m) => m.id === current)) {
          localStorage.setItem(MARKET_KEY, 'ALL');
          return 'ALL';
        }
        return current;
      });
    } catch (error) {
      console.error('Erro ao buscar mercados:', error);
    }
  }, [API_URL]);

  useEffect(() => {
    let active = true;

    const loadInitialMarkets = async () => {
      try {
        const response = await axios.get(`${API_URL}/markets`);
        if (!active) return;
        const list: Market[] = Array.isArray(response.data) ? response.data : [];
        setMarkets(list);
        setSelectedMarket((current) => {
          if (list.length > 0 && current !== 'ALL' && !list.some((m) => m.id === current)) {
            localStorage.setItem(MARKET_KEY, 'ALL');
            return 'ALL';
          }
          return current;
        });
      } catch (error) {
        console.error('Erro ao buscar mercados:', error);
      }
    };

    void loadInitialMarkets();
    return () => {
      active = false;
    };
  }, [API_URL]);

  const handleSelectMarket = (value: string) => {
    setSelectedMarket(value);
    localStorage.setItem(MARKET_KEY, value);
    setSelectedDeliveryId(null);
  };

  const handleSelectOrigin = (value: 'ALL' | OrderOrigin) => {
    setSelectedOrigin(value);
    if (dashboardFilters) {
      setDashboardFilters((prev) => (prev ? { ...prev, origin: value } : null));
    }
    setFilters((prev) => ({ ...prev, origin: value }));
    setSelectedDeliveryId(null);
  };

  const showMarketTags = markets.length > 1 && selectedMarket === 'ALL';
  const activeMarkets = markets.filter((m) => m.active);

  const openMarketModal = () => {
    setEditingMarketId(null);
    setMarketForm(emptyMarketForm());
    setShowMarketModal(true);
    void fetchMarkets();
  };

  const startEditMarket = (m: Market) => {
    setEditingMarketId(m.id);
    setMarketForm({
      name: m.name,
      address: m.address ?? '',
      latitude: String(m.latitude),
      longitude: String(m.longitude),
      radiusMeters: String(m.radiusMeters),
    });
  };

  const cancelEditMarket = () => {
    setEditingMarketId(null);
    setMarketForm(emptyMarketForm());
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      alert('Este navegador não consegue obter a localização.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMarketForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      () => {
        alert('Não foi possível pegar a localização. Digite a latitude e a longitude.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const handleSaveMarket = async (e: FormEvent) => {
    e.preventDefault();
    setLoadingMarket(true);
    const num = (v: string) => Number(v.trim().replace(',', '.'));
    const payload = {
      name: marketForm.name.trim(),
      address: marketForm.address.trim(),
      latitude: num(marketForm.latitude),
      longitude: num(marketForm.longitude),
      radiusMeters: num(marketForm.radiusMeters),
    };
    try {
      if (editingMarketId) await axios.put(`${API_URL}/markets/${editingMarketId}`, payload);
      else await axios.post(`${API_URL}/markets`, payload);
      cancelEditMarket();
      await fetchMarkets();
    } catch (error) {
      alert(getErrorMessage(error, 'Erro ao salvar o mercado.'));
    } finally {
      setLoadingMarket(false);
    }
  };

  const handleToggleMarket = async (m: Market) => {
    if (
      m.active &&
      !window.confirm(`Desativar "${m.name}"? Os caixas deste mercado não conseguirão mais entrar.`)
    ) {
      return;
    }
    try {
      await axios.put(`${API_URL}/markets/${m.id}`, { active: !m.active });
      await fetchMarkets();
    } catch (error) {
      alert(getErrorMessage(error, 'Erro ao atualizar o mercado.'));
    }
  };

  const handleDeleteMarket = async (m: Market) => {
    if (!window.confirm(`Excluir o mercado "${m.name}"? Esta ação não pode ser desfeita.`)) return;
    try {
      await axios.delete(`${API_URL}/markets/${m.id}`);
      await fetchMarkets();
    } catch (error) {
      alert(getErrorMessage(error, 'Erro ao excluir o mercado.'));
    }
  };

  const fetchVehicles = useCallback(async () => {
    setLoadingVehiclesList(true);
    try {
      const response = await axios.get(`${API_URL}/vehicles`);
      setVehicles(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Erro ao buscar veículos:', error);
    } finally {
      setLoadingVehiclesList(false);
    }
  }, [API_URL]);

  const openVehicleModal = () => {
    setEditingVehicleId(null);
    setVehicleForm(emptyVehicleForm());
    setVehicleSearch('');
    setShowVehicleModal(true);
    void fetchVehicles();
  };

  const startEditVehicle = (v: AdminVehicle) => {
    setEditingVehicleId(v.id);
    setVehicleForm({
      name: v.name,
      plate: v.plate,
    });
  };

  const cancelEditVehicle = () => {
    setEditingVehicleId(null);
    setVehicleForm(emptyVehicleForm());
  };

  const handleSaveVehicle = async (e: FormEvent) => {
    e.preventDefault();
    const name = vehicleForm.name.trim();
    const plate = vehicleForm.plate.trim().toUpperCase().replace(/\s+/g, '');

    if (!name) {
      alert('Informe o modelo/nome do veículo.');
      return;
    }
    if (plate.length < 7) {
      alert('Informe uma placa válida.');
      return;
    }

    setLoadingVehicle(true);
    try {
      const payload = { name, plate };
      if (editingVehicleId) {
        await axios.put(`${API_URL}/vehicles/${editingVehicleId}`, payload);
      } else {
        await axios.post(`${API_URL}/vehicles`, payload);
      }
      cancelEditVehicle();
      await fetchVehicles();
    } catch (error) {
      alert(getErrorMessage(error, 'Erro ao salvar o veículo.'));
    } finally {
      setLoadingVehicle(false);
    }
  };

  const handleToggleVehicle = async (v: AdminVehicle) => {
    if (
      v.active &&
      !window.confirm(
        `Desativar "${v.name} (${v.plate})"? Ele não aparecerá mais para seleção no caixa.`,
      )
    ) {
      return;
    }
    try {
      await axios.put(`${API_URL}/vehicles/${v.id}`, { active: !v.active });
      await fetchVehicles();
    } catch (error) {
      alert(getErrorMessage(error, 'Erro ao atualizar o veículo.'));
    }
  };

  const handleDeleteVehicle = async (v: AdminVehicle) => {
    if (
      !window.confirm(
        `Excluir o veículo "${v.name} (${v.plate})"? Esta ação não pode ser desfeita.`,
      )
    ) {
      return;
    }
    try {
      await axios.delete(`${API_URL}/vehicles/${v.id}`);
      if (editingVehicleId === v.id) cancelEditVehicle();
      await fetchVehicles();
    } catch (error) {
      alert(getErrorMessage(error, 'Erro ao excluir o veículo.'));
    }
  };

  const fetchUsers = async () => {
    try {
      const response = await axios.get(`${API_URL}/users`);
      setUsersList(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Erro ao buscar usuários:', error);
    }
  };

  const openUserModal = () => {
    setEditingUserId(null);
    setNewUser(emptyUserForm());
    setUserFilters({ search: '', role: 'ALL', marketId: selectedMarket });
    setShowUserModal(true);
    void fetchUsers();
  };

  const startEditUser = (u: AdminUser) => {
    setEditingUserId(u.id);
    setNewUser({
      name: u.name,
      email: u.email,
      password: '',
      role: roleToFormValue(u.role),
      marketId: u.marketId ?? u.market?.id ?? '',
    });
  };

  const cancelEditUser = () => {
    setEditingUserId(null);
    setNewUser(emptyUserForm());
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (newUser.role === 'CAIXA' && !newUser.marketId) {
      alert('Escolha o mercado do caixa.');
      return;
    }
    setLoadingUser(true);
    try {
      if (editingUserId) {
        const payload: Record<string, unknown> = {
          name: newUser.name.trim(),
          email: newUser.email.trim(),
          role: newUser.role,
          marketId: newUser.role === 'CAIXA' ? newUser.marketId : null,
        };
        if (newUser.password.trim() !== '') {
          payload.password = newUser.password;
        }
        await axios.put(`${API_URL}/users/${editingUserId}`, payload);
        cancelEditUser();
        await fetchUsers();
        alert('Usuário atualizado com sucesso!');
      } else {
        await axios.post(`${API_URL}/users`, {
          ...newUser,
          name: newUser.name.trim(),
          email: newUser.email.trim(),
          marketId: newUser.role === 'CAIXA' ? newUser.marketId : undefined,
        });
        setNewUser(emptyUserForm());
        await fetchUsers();
        alert('Usuário cadastrado com sucesso!');
      }
    } catch (error) {
      alert(
        getErrorMessage(
          error,
          editingUserId ? 'Erro ao atualizar usuário.' : 'Erro ao cadastrar usuário.',
        ),
      );
    } finally {
      setLoadingUser(false);
    }
  };

  const handleChangeRole = (role: string) => {
    const defaultMarket =
      selectedMarket !== 'ALL' && activeMarkets.some((m) => m.id === selectedMarket)
        ? selectedMarket
        : activeMarkets[0]?.id ?? '';
    setNewUser((u) => ({ ...u, role, marketId: role === 'CAIXA' ? u.marketId || defaultMarket : '' }));
  };

  const handleDeleteUser = async (id: string) => {
    if (!window.confirm('Tem certeza que deseja excluir este usuário? Esta ação não pode ser desfeita.')) {
      return;
    }
    try {
      await axios.delete(`${API_URL}/users/${id}`);
      if (editingUserId === id) cancelEditUser();
      await fetchUsers();
    } catch (error) {
      alert(getErrorMessage(error, 'Erro ao excluir usuário.'));
    }
  };

  const fetchCustomers = useCallback(async () => {
    setLoadingCustomers(true);
    try {
      const response = await axios.get(`${API_URL}/customers`, { params: { marketId: 'ALL' } });
      setCustomersList(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error('Erro ao buscar clientes:', error);
    } finally {
      setLoadingCustomers(false);
    }
  }, [API_URL]);

  const openCustomerModal = () => {
    setEditingCustomer(null);
    setCustomerEditForm(emptyCustomerEditForm());
    setCustomerFilters({ search: '', marketId: selectedMarket, type: 'ALL' });
    setShowCustomerModal(true);
    void fetchCustomers();
  };

  const startEditCustomer = (c: AdminCustomer) => {
    setEditingCustomer(c);
    setCustomerEditForm({
      name: c.name ?? '',
      phone: c.phone ?? '',
      neighborhood: c.neighborhood ?? '',
      street: c.street ?? '',
      number: c.number ?? '',
      reference: c.reference ?? '',
      isRural: Boolean(c.isRural),
      marketId: c.marketId ?? c.market?.id ?? '',
    });
  };

  const cancelEditCustomer = () => {
    if (savingCustomer) return;
    setEditingCustomer(null);
    setCustomerEditForm(emptyCustomerEditForm());
  };

  const handleSaveCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;

    const name = customerEditForm.name.trim();
    const neighborhood = customerEditForm.neighborhood.trim();
    const street = customerEditForm.street.trim();
    const number = customerEditForm.number.trim();

    if (!name) {
      alert('Informe o nome do cliente.');
      return;
    }
    if (!neighborhood) {
      alert('Informe o bairro do cliente.');
      return;
    }
    if (!customerEditForm.isRural && (!street || !number)) {
      alert('Informe a rua e o número (ou marque como sítio / zona rural).');
      return;
    }

    setSavingCustomer(true);
    try {
      await axios.put(`${API_URL}/customers/${editingCustomer.id}`, {
        name,
        phone: customerEditForm.phone.trim() || null,
        neighborhood,
        street: street || null,
        number: number || null,
        reference: customerEditForm.reference.trim() || null,
        isRural: customerEditForm.isRural,
        marketId: customerEditForm.marketId || null,
      });
      setEditingCustomer(null);
      setCustomerEditForm(emptyCustomerEditForm());
      await fetchCustomers();
      await fetchMarkets();
      alert('Cliente atualizado com sucesso!');
    } catch (error) {
      alert(getErrorMessage(error, 'Erro ao atualizar cliente.'));
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleDeleteCustomer = async (c: AdminCustomer) => {
    if (!window.confirm(`Excluir o cliente "${c.name}"? Esta ação não pode ser desfeita.`)) return;
    setDeletingCustomerId(c.id);
    try {
      await axios.delete(`${API_URL}/customers/${c.id}`);
      if (editingCustomer?.id === c.id) {
        setEditingCustomer(null);
        setCustomerEditForm(emptyCustomerEditForm());
      }
      await fetchCustomers();
      await fetchMarkets();
    } catch (error) {
      alert(
        getErrorMessage(
          error,
          'Não foi possível excluir este cliente. Verifique se ele possui entregas vinculadas.',
        ),
      );
    } finally {
      setDeletingCustomerId(null);
    }
  };

  const loadHistory = useCallback(
    async (source: HistoryFilters) => {
      setLoadingHistory(true);
      try {
        const response = await axios.get(`${API_URL}/admin/history`, {
          params: {
            startDate: source.startDate,
            endDate: source.endDate,
            status: 'ALL',
            marketId: selectedMarket,
          },
        });
        setHistoryData(response.data);
      } catch (error) {
        console.error('Erro ao buscar histórico:', error);
        alert('Erro ao buscar histórico.');
      } finally {
        setLoadingHistory(false);
      }
    },
    [API_URL, selectedMarket],
  );

  const fetchHistory = (e?: FormEvent) => {
    if (e) {
      e.preventDefault();
      setHistoryTouched(true);
    }
    return loadHistory(filters);
  };

  const openHistoryModal = () => {
    setHistoryTouched(false);
    setShowHistoryModal(true);
    void loadHistory(filters);
  };

  const applyFiltersToDashboard = (nextFilters: HistoryFilters) => {
    setDashboardFilters({ ...nextFilters });
    setSelectedOrigin(nextFilters.origin);
    if (nextFilters.driver && nextFilters.driver !== 'ALL' && nextFilters.driver !== 'NONE') {
      setTripDriver(nextFilters.driver);
    } else {
      setTripDriver('ALL');
    }
    setSelectedDeliveryId(null);
    setShowHistoryModal(false);
  };

  const closeHistoryModal = () => {
    if (historyTouched) {
      applyFiltersToDashboard(filters);
      return;
    }
    setShowHistoryModal(false);
  };

  const clearDashboardFilters = () => {
    setDashboardFilters(null);
    setSelectedOrigin('ALL');
    setFilters((prev) => ({ ...prev, origin: 'ALL' }));
    setTripDriver('ALL');
    setSelectedDeliveryId(null);
  };

  useEffect(() => {
    const restored = restoredState.current;
    if (!restored?.openHistory && restored?.dashboardFilters === undefined) return;
    restoredState.current = null;
    navigate(location.pathname, { replace: true, state: null });

    if (!restored.openHistory) return;

    let active = true;
    const source = restored.filters
      ? { ...defaultHistoryFilters(), ...restored.filters }
      : defaultHistoryFilters();

    const loadRestoredHistory = async () => {
      try {
        const response = await axios.get(`${API_URL}/admin/history`, {
          params: {
            startDate: source.startDate,
            endDate: source.endDate,
            status: 'ALL',
            marketId: selectedMarket,
          },
        });
        if (active) setHistoryData(response.data);
      } catch (error) {
        console.error('Erro ao buscar histórico:', error);
        if (active) alert('Erro ao buscar histórico.');
      } finally {
        if (active) setLoadingHistory(false);
      }
    };

    void loadRestoredHistory();
    return () => {
      active = false;
    };
  }, [API_URL, selectedMarket, navigate, location.pathname]);

  const updateFilter = <K extends keyof HistoryFilters>(key: K, value: HistoryFilters[K]) => {
    setHistoryTouched(true);
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const goToDetails = (deliveryId: string, fromHistory = false) =>
    navigate(
      `/admin/entrega/${deliveryId}`,
      fromHistory
        ? { state: { from: 'history', filters, dashboardFilters } }
        : dashboardFilters
          ? { state: { from: 'dashboard', dashboardFilters } }
          : undefined,
    );

  const getTripsByDriver = (): Record<string, TripView[]> => {
    if (!data) return {};
    const allTrips = data.trips ?? [];
    const ms = (iso?: string | null) => (iso ? new Date(iso).getTime() : null);
    const sortKey = (d: DashboardDelivery) => ms(d.startedAt) ?? ms(d.createdAt) ?? 0;

    const byDriver: Record<string, { name: string; deliveries: DashboardDelivery[] }> = {};
    data.history.forEach((d) => {
      if (!d.driver) return;
      if (d.status === 'CANCELED' && dashboardFilters?.status !== 'CANCELED') return;
      if (tripDriver !== 'ALL' && d.driver.id !== tripDriver) return;
      if (!byDriver[d.driver.id]) byDriver[d.driver.id] = { name: d.driver.name, deliveries: [] };
      byDriver[d.driver.id].deliveries.push(d);
    });

    const result: Record<string, TripView[]> = {};

    Object.entries(byDriver).forEach(([driverId, { name, deliveries }]) => {
      const views: Omit<TripView, 'numero'>[] = [];

      allTrips
        .filter((t) => t.driverId === driverId)
        .forEach((t) => {
          const entregas = deliveries
            .filter((d) => d.tripId === t.id)
            .sort((a, b) => sortKey(a) - sortKey(b));
          if (entregas.length === 0) return;
          const left = new Date(t.leftAt).getTime();
          const back = ms(t.returnedAt);
          views.push({
            id: t.id,
            dataReferencia: t.leftAt,
            primeiraSaida: t.leftAt,
            retornoBase: t.returnedAt,
            aindaFora: back === null,
            qtdEntregas: entregas.length,
            estimado: t.estimated,
            aguardandoSaida: false,
            tempoForaMercado: Math.max(0, Math.round(((back ?? now) - left) / 60000)),
            entregas,
          });
        });

      const orphans = deliveries.filter((d) => !d.tripId);

      const legacy = orphans.filter((d) => d.startedAt).sort((a, b) => sortKey(a) - sortKey(b));
      let group: DashboardDelivery[] = [];
      const flush = () => {
        if (group.length === 0) return;
        const first = ms(group[0].startedAt)!;
        const unfinished = group.some((d) => !d.finishedAt);
        const lastEnd = Math.max(...group.map((d) => ms(d.finishedAt) ?? 0));
        views.push({
          id: `legacy-${group[0].id}`,
          dataReferencia: group[0].startedAt!,
          primeiraSaida: group[0].startedAt,
          retornoBase: null,
          aindaFora: unfinished,
          qtdEntregas: group.length,
          estimado: true,
          aguardandoSaida: false,
          tempoForaMercado: Math.max(0, Math.round(((unfinished ? now : lastEnd) - first) / 60000)),
          entregas: group,
        });
        group = [];
      };
      legacy.forEach((d) => {
        if (group.length > 0) {
          const prevEnd = group.some((x) => !x.finishedAt)
            ? now
            : Math.max(...group.map((x) => ms(x.finishedAt) ?? 0));
          if ((ms(d.startedAt)! - prevEnd) / 60000 > 90) flush();
        }
        group.push(d);
      });
      flush();

      views.sort(
        (a, b) => new Date(a.dataReferencia).getTime() - new Date(b.dataReferencia).getTime(),
      );
      const numbered: TripView[] = views.map((v, index) => ({ ...v, numero: index + 1 }));

      const waiting = orphans.filter((d) => !d.startedAt).sort((a, b) => sortKey(a) - sortKey(b));
      if (waiting.length > 0) {
        numbered.push({
          id: `waiting-${driverId}`,
          numero: 0,
          dataReferencia: waiting[0].createdAt,
          primeiraSaida: null,
          retornoBase: null,
          aindaFora: false,
          qtdEntregas: waiting.length,
          tempoForaMercado: 0,
          estimado: false,
          aguardandoSaida: true,
          entregas: waiting,
        });
      }

      if (numbered.length > 0) result[name] = numbered;
    });

    return result;
  };

  if (loading || !data) {
    return (
      <div className="flex-1 flex items-center justify-center h-full">
        <Loader2 className="animate-spin text-[#1A4B9F]" size={40} />
      </div>
    );
  }

  const viagensAgrupadas = getTripsByDriver();

  const todasViagens = Object.values(viagensAgrupadas).flat();
  const viagensComTempo = todasViagens.filter(
    (v) => !v.aguardandoSaida && !v.aindaFora && v.tempoForaMercado > 0,
  );
  const mediaTempoFora =
    viagensComTempo.length > 0
      ? Math.round(
          viagensComTempo.reduce((acc, v) => acc + v.tempoForaMercado, 0) / viagensComTempo.length,
        )
      : 0;

  const activeDashboardDeliveries = data.history.filter((d) => d.status !== 'CANCELED');
  const metricStoreCount =
    data.metrics.storeCount ??
    activeDashboardDeliveries.filter((d) => getOrderOrigin(d.origin) === 'STORE').length;
  const metricDeliveryCount =
    data.metrics.deliveryCount ??
    activeDashboardDeliveries.filter((d) => getOrderOrigin(d.origin) === 'DELIVERY').length;

  const searchTerm = filters.search.toLowerCase();
  const filteredHistory = historyData.filter((h) => {
    const matchesSearch =
      h.customer.name.toLowerCase().includes(searchTerm) ||
      (h.driver?.name.toLowerCase().includes(searchTerm) ?? false) ||
      (h.vehicle?.name.toLowerCase().includes(searchTerm) ?? false) ||
      (h.vehicle?.plate.toLowerCase().includes(searchTerm) ?? false) ||
      (h.customer.neighborhood?.toLowerCase().includes(searchTerm) ?? false) ||
      (h.market?.name?.toLowerCase().includes(searchTerm) ?? false);
    const matchesDriver =
      filters.driver === 'ALL' ||
      (filters.driver === 'NONE' ? !h.driver : h.driver?.id === filters.driver);
    const matchesStatus = filters.status === 'ALL' || h.status === filters.status;
    const matchesOrigin = filters.origin === 'ALL' || getOrderOrigin(h.origin) === filters.origin;
    return matchesSearch && matchesDriver && matchesStatus && matchesOrigin;
  });

  const vehicleSearchTerm = vehicleSearch.trim().toLowerCase();
  const filteredVehicles = vehicles.filter((v) => {
    if (!vehicleSearchTerm) return true;
    return (
      v.name.toLowerCase().includes(vehicleSearchTerm) ||
      v.plate.toLowerCase().includes(vehicleSearchTerm)
    );
  });

  const userSearchTerm = userFilters.search.trim().toLowerCase();
  const filteredUsers = usersList.filter((u) => {
    const userRole = normalizeUserRole(u.role);
    const userMarketId = u.marketId ?? u.market?.id ?? null;

    const matchesSearch =
      !userSearchTerm ||
      u.name.toLowerCase().includes(userSearchTerm) ||
      u.email.toLowerCase().includes(userSearchTerm) ||
      (u.market?.name?.toLowerCase().includes(userSearchTerm) ?? false);

    const matchesRole = userFilters.role === 'ALL' || userRole === userFilters.role;

    const matchesMarket =
      userFilters.marketId === 'ALL' ||
      (userFilters.marketId === 'NONE' ? !userMarketId : userMarketId === userFilters.marketId);

    return matchesSearch && matchesRole && matchesMarket;
  });

  const customerSearchTerm = customerFilters.search.trim().toLowerCase();
  const filteredCustomers = customersList.filter((c) => {
    const customerMarketId = c.marketId ?? c.market?.id ?? null;

    const matchesSearch =
      !customerSearchTerm ||
      c.name.toLowerCase().includes(customerSearchTerm) ||
      (c.phone?.toLowerCase().includes(customerSearchTerm) ?? false) ||
      (c.neighborhood?.toLowerCase().includes(customerSearchTerm) ?? false) ||
      (c.street?.toLowerCase().includes(customerSearchTerm) ?? false) ||
      (c.market?.name?.toLowerCase().includes(customerSearchTerm) ?? false);

    const matchesMarket =
      customerFilters.marketId === 'ALL' ||
      (customerFilters.marketId === 'NONE'
        ? !customerMarketId
        : customerMarketId === customerFilters.marketId);

    const matchesType =
      customerFilters.type === 'ALL' ||
      (customerFilters.type === 'RURAL' ? Boolean(c.isRural) : !c.isRural);

    return matchesSearch && matchesMarket && matchesType;
  });

  const historyDriverNames: Record<string, string> = {};
  historyData.forEach((h) => {
    if (h.driver) historyDriverNames[h.driver.id] = h.driver.name;
  });
  const historyDrivers = Object.entries(historyDriverNames).sort((a, b) =>
    a[1].localeCompare(b[1]),
  );

  const totalPaid = filteredHistory
    .filter((h) => h.isPaid)
    .reduce((sum, h) => sum + (h.amount ?? 0), 0);
  const totalToCollect = filteredHistory
    .filter((h) => !h.isPaid)
    .reduce((sum, h) => sum + (h.amount ?? 0), 0);

  const activeDriverFilterName =
    dashboardFilters && dashboardFilters.driver !== 'ALL'
      ? dashboardFilters.driver === 'NONE'
        ? 'Sem motorista'
        : data.drivers.find((d) => d.id === dashboardFilters.driver)?.name ??
          historyDriverNames[dashboardFilters.driver] ??
          'Motorista selecionado'
      : null;

  return (
    <div className="flex flex-col gap-6 h-full pb-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#1A4B9F]">Gestão de Entregas</h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            {dashboardFilters ? 'Exibindo período filtrado' : 'Monitoramento em tempo real'}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-full pl-3 pr-1 py-0.5 shadow-sm">
            <Store size={14} className="text-[#1A4B9F]" />
            <select
              value={selectedMarket}
              onChange={(e) => handleSelectMarket(e.target.value)}
              className="text-xs font-semibold text-gray-700 bg-transparent outline-none py-1 pr-2 max-w-[180px]"
              title="Filtrar por mercado"
            >
              <option value="ALL">Todos os mercados</option>
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.active ? '' : ' (desativado)'}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-full pl-3 pr-1 py-0.5 shadow-sm">
            <Truck size={14} className="text-purple-600" />
            <select
              value={effectiveOrigin}
              onChange={(e) => handleSelectOrigin(e.target.value as 'ALL' | OrderOrigin)}
              className="text-xs font-semibold text-gray-700 bg-transparent outline-none py-1 pr-2"
              title="Filtrar por origem"
            >
              <option value="ALL">Loja e Delivery</option>
              <option value="STORE">Somente Loja</option>
              <option value="DELIVERY">Somente Delivery</option>
            </select>
          </div>
          <button
            onClick={openMarketModal}
            className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-1.5 rounded-full text-xs font-semibold shadow-sm hover:bg-indigo-700 transition-colors"
          >
            <Store size={14} /> Mercados
          </button>
          <button
            onClick={openVehicleModal}
            className="flex items-center gap-2 bg-slate-700 text-white px-4 py-1.5 rounded-full text-xs font-semibold shadow-sm hover:bg-slate-800 transition-colors"
          >
            <Car size={14} /> Veículos
          </button>
          <button
            onClick={openCustomerModal}
            className="flex items-center gap-2 bg-amber-600 text-white px-4 py-1.5 rounded-full text-xs font-semibold shadow-sm hover:bg-amber-700 transition-colors"
          >
            <User size={14} /> Clientes
          </button>
          <button
            onClick={openHistoryModal}
            className="flex items-center gap-2 bg-green-600 text-white px-4 py-1.5 rounded-full text-xs font-semibold shadow-sm hover:bg-green-700 transition-colors"
          >
            <Calendar size={14} /> Histórico Filtrado
          </button>
          <button
            onClick={openUserModal}
            className="flex items-center gap-2 bg-[#1A4B9F] text-white px-4 py-1.5 rounded-full text-xs font-semibold shadow-sm hover:bg-blue-800 transition-colors"
          >
            <Users size={14} /> Gerenciar Equipe
          </button>
          <div className="flex items-center gap-2 text-green-600 bg-green-50 border border-green-100 px-3 py-1.5 rounded-full text-xs font-semibold shadow-sm">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
            GPS ao vivo
          </div>
        </div>
      </div>

      {dashboardFilters && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap text-xs text-blue-950">
            <Calendar size={16} className="text-[#1A4B9F] shrink-0" />
            <span className="font-bold">Filtro ativo na tela principal:</span>
            <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
              {formatInputDateLabel(dashboardFilters.startDate)} até{' '}
              {formatInputDateLabel(dashboardFilters.endDate)}
            </span>
            {dashboardFilters.origin !== 'ALL' && (
              <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
                Origem: {originLabelMap[dashboardFilters.origin]}
              </span>
            )}
            {activeDriverFilterName && (
              <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
                Motorista: {activeDriverFilterName}
              </span>
            )}
            {dashboardFilters.status !== 'ALL' && (
              <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
                Situação: {statusLabelMap[dashboardFilters.status] ?? dashboardFilters.status}
              </span>
            )}
            {dashboardFilters.search.trim() && (
              <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
                Busca: "{dashboardFilters.search.trim()}"
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openHistoryModal}
              className="text-xs font-semibold text-[#1A4B9F] bg-white border border-blue-200 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors"
            >
              Alterar filtro
            </button>
            <button
              type="button"
              onClick={clearDashboardFilters}
              className="text-xs font-bold text-white bg-[#1A4B9F] hover:bg-blue-800 px-3 py-1.5 rounded-lg transition-colors"
            >
              Limpar filtro (tempo real)
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-center">
          <Package size={20} className="text-indigo-600 mb-2" />
          <span className="text-2xl font-bold text-gray-800">{data.metrics.totalToday}</span>
          <span className="text-[10px] sm:text-xs text-gray-400 font-medium mt-1">
            {dashboardFilters ? 'Entregas no período' : 'Entregas do dia'}
          </span>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className="text-[10px] font-bold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded">
              Loja: {metricStoreCount}
            </span>
            <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded">
              Delivery: {metricDeliveryCount}
            </span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-center">
          <CheckCircle2 size={20} className="text-green-500 mb-2" />
          <span className="text-2xl font-bold text-gray-800">{data.metrics.completed}</span>
          <span className="text-[10px] sm:text-xs text-gray-400 font-medium mt-1">Finalizadas</span>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-center">
          <Clock size={20} className="text-orange-500 mb-2" />
          <span className="text-2xl font-bold text-gray-800">{data.metrics.pending}</span>
          <span className="text-[10px] sm:text-xs text-gray-400 font-medium mt-1">
            Pendentes / em rota
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-center">
          <Hourglass size={20} className="text-red-500 mb-2" />
          <span className="text-2xl font-bold text-gray-800 flex items-baseline gap-1">
            {mediaTempoFora} <span className="text-sm font-normal text-gray-500">min</span>
          </span>
          <span className="text-[10px] sm:text-xs text-gray-400 font-medium mt-1">
            Tempo médio fora
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-center col-span-2 md:col-span-1">
          <Route size={20} className="text-purple-600 mb-2" />
          <span className="text-2xl font-bold text-gray-800 flex items-baseline gap-1">
            {data.metrics.avgRouteTime} <span className="text-sm font-normal text-gray-500">min</span>
          </span>
          <span className="text-[10px] sm:text-xs text-gray-400 font-medium mt-1">
            Tempo de rota médio
          </span>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        <div className="flex-1 bg-white rounded-xl shadow-sm border border-gray-100 relative z-0 overflow-hidden min-h-[420px]">
          <button
            type="button"
            onClick={() => setSelectedDeliveryId(null)}
            className={`absolute top-3 right-3 z-[400] flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold shadow-md transition-colors ${
              selectedDeliveryId
                ? 'bg-[#1A4B9F] text-white hover:bg-blue-800'
                : 'bg-white/95 text-gray-700 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            <MapPin size={14} />
            {selectedDeliveryId ? 'Ver todas as localizações' : 'Todas as localizações'}
          </button>

          <DeliveryMap
            drivers={data.drivers}
            deliveries={data.history}
            selectedDeliveryId={selectedDeliveryId}
          />
        </div>

        <div className="w-full lg:w-[320px] bg-white rounded-xl shadow-sm border border-gray-100 p-5 flex flex-col min-h-[400px] z-10">
          <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-5">
            Motoristas
          </h3>
          <div className="flex-1 overflow-y-auto space-y-5">
            {data.drivers.length === 0 && (
              <p className="text-sm text-gray-400">Nenhum motorista cadastrado.</p>
            )}

            {data.drivers.map((driver) => (
              <div key={driver.id} className="pb-4 border-b border-gray-50 last:border-0">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-7 h-7 rounded-full ${getAvatarColor(driver.name)} text-white flex items-center justify-center text-xs font-bold uppercase`}
                    >
                      {driver.name.charAt(0)}
                    </div>
                    <span className="font-bold text-gray-800 text-sm capitalize">{driver.name}</span>
                  </div>

                  {driver.connectionStatus === 'ONLINE' && (
                    <span className="text-[10px] font-bold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                      Online
                    </span>
                  )}
                  {driver.connectionStatus === 'SINAL_PERDIDO' && (
                    <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <AlertTriangle size={10} /> Sinal perdido
                    </span>
                  )}
                  {driver.connectionStatus === 'DESCONECTADO' && (
                    <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <WifiOff size={10} /> Desconectado
                    </span>
                  )}
                </div>

                {driver.connectionStatus === 'DESCONECTADO' ? (
                  <div className="text-gray-400 text-xs font-medium mb-1">
                    Motorista desconectado
                  </div>
                ) : driver.status === 'EM_ROTA' && driver.currentDelivery?.startedAt ? (
                  <>
                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      <div className="bg-[#1A4B9F] text-white text-[10px] font-semibold px-2 py-1 rounded w-fit">
                        Fora do mercado há{' '}
                        {formatDuration(
                          calcMinutesNumber(
                            driver.openTripLeftAt ?? driver.currentDelivery.startedAt,
                            now,
                          ),
                        )}
                      </div>
                      {!isSameDay(driver.currentDelivery.createdAt, now) && (
                        <span className="font-semibold bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full text-[10px]">
                          Dia {formatShortDate(driver.currentDelivery.createdAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 leading-tight">
                      → Indo para {driver.currentDelivery?.customer?.neighborhood}
                      {markets.length > 1 &&
                        driver.currentDelivery?.market?.name &&
                        ` (${driver.currentDelivery.market.name})`}
                      {(driver.queuedCount ?? 0) > 0 && ` · +${driver.queuedCount} aguardando`}
                    </p>
                    {driver.currentDelivery.vehicle && (
                      <div className="mt-1.5">
                        <VehicleBadge vehicle={driver.currentDelivery.vehicle} />
                      </div>
                    )}
                  </>
                ) : driver.status === 'VOLTANDO' ? (
                  <div className="text-[#1A4B9F] text-xs font-semibold mb-1">
                    Fora do mercado há {formatDuration(calcMinutesNumber(driver.openTripLeftAt, now))}{' '}
                    · voltando
                    {(driver.queuedCount ?? 0) > 0 && (
                      <span className="text-gray-500 font-medium">
                        {' '}
                        · {driver.queuedCount} aguardando
                      </span>
                    )}
                  </div>
                ) : driver.status === 'NO_MERCADO' ? (
                  <div className="text-[#E65100] text-xs font-semibold mb-1 flex items-center gap-1.5">
                    <Circle size={8} fill="currentColor" /> Disponível no mercado
                    {markets.length > 1 && driver.currentMarket?.name
                      ? ` ${driver.currentMarket.name}`
                      : ''}
                    {(driver.queuedCount ?? 0) > 0 && (
                      <span className="text-gray-500 font-medium">
                        · {driver.queuedCount} aguardando saída
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-gray-400 text-xs font-medium mb-1">
                    Aguardando localização
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className={`rounded-xl shadow-sm border p-5 ${
          unassigned.length > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-gray-100'
        }`}
      >
        <div className="flex items-center gap-2 mb-4">
          <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
            Entregas sem motorista
          </h3>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              unassigned.length > 0 ? 'bg-[#E65100] text-white' : 'bg-gray-100 text-gray-500'
            }`}
          >
            {unassigned.length}
          </span>
        </div>

        {unassigned.length === 0 ? (
          <p className="text-sm text-gray-400">
            {dashboardFilters || effectiveOrigin !== 'ALL'
              ? 'Nenhuma entrega sem motorista para o filtro selecionado.'
              : 'Todas as entregas abertas já têm motorista.'}
          </p>
        ) : (
          <div className="space-y-2">
            {unassigned.map((d) => {
              const summary = getProcessSummary(d.attempts);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => goToDetails(d.id)}
                  className="w-full text-left flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-white border border-amber-200 hover:border-[#E65100] transition-colors"
                >
                  <div>
                    <p className="font-semibold text-gray-800 capitalize text-sm flex items-center gap-2 flex-wrap">
                      {d.customer.name}
                      <OriginBadge origin={d.origin} />
                      {showMarketTags && <MarketBadge name={d.market?.name} />}
                      <VehicleBadge vehicle={d.vehicle} />
                      {summary.postponeCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                          <AlertTriangle size={10} /> {summary.postponeCount} tentativa(s) adiada(s)
                        </span>
                      )}
                      {summary.wasReassigned && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-[#1A4B9F] border border-indigo-200">
                          <RefreshCw size={10} /> Reatribuída
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500">
                      {[
                        d.customer.neighborhood,
                        [d.customer.street, d.customer.number].filter(Boolean).join(', '),
                      ]
                        .filter(Boolean)
                        .join(' — ')}
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Registrada {formatTimeWithDate(d.createdAt, now)} · aguardando há{' '}
                      {formatDuration(calcMinutesNumber(d.createdAt, now))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <PaymentChips delivery={d} />
                    <ChevronRight size={16} className="text-gray-400" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 overflow-hidden flex flex-col">
        <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
          <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">
            {dashboardFilters
              ? 'Relatório de Viagens e Entregas (Período Filtrado)'
              : 'Relatório de Viagens e Entregas (Hoje e Em Aberto)'}
          </h3>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={tripDriver}
              onChange={(e) => setTripDriver(e.target.value)}
              className="border border-gray-300 rounded-lg px-2 py-1 text-xs bg-white outline-none focus:border-[#1A4B9F]"
            >
              <option value="ALL">Todos os motoristas</option>
              {data.drivers.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.name}
                </option>
              ))}
            </select>
            {selectedDeliveryId && (
              <button
                type="button"
                onClick={() => setSelectedDeliveryId(null)}
                className="flex items-center gap-1.5 text-xs font-semibold text-[#1A4B9F] bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-full transition-colors"
              >
                <MapPin size={12} /> Ver todas as localizações no mapa
              </button>
            )}
          </div>
        </div>

        {Object.keys(viagensAgrupadas).length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-6">
            {dashboardFilters || effectiveOrigin !== 'ALL'
              ? 'Nenhuma entrega encontrada para o filtro selecionado.'
              : 'Nenhuma entrega registrada hoje.'}
          </p>
        ) : (
          <div className="space-y-6">
            {Object.entries(viagensAgrupadas).map(([driverName, viagens]) => (
              <div key={driverName} className="border border-gray-100 rounded-lg p-4 bg-gray-50/50">
                <h4 className="font-bold text-[#1A4B9F] capitalize mb-3 flex items-center gap-2">
                  <div
                    className={`w-6 h-6 rounded-full ${getAvatarColor(driverName)} text-white flex items-center justify-center text-[10px] font-bold uppercase`}
                  >
                    {driverName.charAt(0)}
                  </div>
                  Motorista: {driverName}
                </h4>

                <div className="space-y-4">
                  {viagens.map((viagem) => (
                    <div
                      key={viagem.id}
                      className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm hover:border-blue-200 transition-colors"
                    >
                      <div className="flex flex-wrap gap-4 justify-between items-center mb-4 pb-3 border-b border-gray-50">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                              {viagem.aguardandoSaida
                                ? 'Aguardando saída'
                                : `Viagem #${viagem.numero}`}
                            </span>
                            {viagem.estimado && (
                              <span className="text-[10px] font-semibold text-gray-400">
                                (estimado, sem GPS)
                              </span>
                            )}
                            {!isSameDay(viagem.dataReferencia, now) && (
                              <span className="font-semibold bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full text-[10px]">
                                Dia {formatShortDate(viagem.dataReferencia)}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-gray-800 mt-1 flex items-center gap-2">
                            {viagem.primeiraSaida
                              ? `Saiu às ${formatTimeWithDate(viagem.primeiraSaida, now)}`
                              : 'Ainda no mercado'}
                            {viagem.primeiraSaida && <span className="text-gray-300">→</span>}
                            {viagem.retornoBase ? (
                              <span className="text-green-700">
                                Voltou às {formatTimeWithDate(viagem.retornoBase, now)}
                              </span>
                            ) : viagem.aindaFora ? (
                              <span className="text-blue-600 animate-pulse">Fora do mercado</span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex gap-6">
                          <div className="text-center">
                            <div className="text-[10px] uppercase font-bold text-gray-400 mb-1">
                              Tempo Fora do Mercado
                            </div>
                            <div
                              className={`text-sm font-bold px-2.5 py-0.5 rounded text-center inline-block ${
                                viagem.aindaFora
                                  ? 'text-[#E53E3E] bg-red-50 animate-pulse'
                                  : 'text-[#1A4B9F] bg-blue-50'
                              }`}
                            >
                              {viagem.primeiraSaida ? formatDuration(viagem.tempoForaMercado) : '-'}
                            </div>
                          </div>
                          <div className="text-center">
                            <div className="text-[10px] uppercase font-bold text-gray-400 mb-1">
                              Entregas Feitas
                            </div>
                            <div className="text-sm font-bold text-gray-800 bg-gray-100 px-3 py-0.5 rounded text-center inline-block">
                              {viagem.qtdEntregas}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        {viagem.entregas.map((entrega, idx) => {
                          const isFromPreviousDay = !isSameDay(entrega.createdAt, now);
                          const horaInicio = entrega.startedAt
                            ? formatTimeWithDate(entrega.startedAt, now)
                            : null;
                          const horaFim = entrega.finishedAt
                            ? formatTimeWithDate(entrega.finishedAt, now)
                            : null;
                          const summary = getProcessSummary(entrega.attempts);

                          let tagClass = 'bg-gray-50 text-gray-600 border border-gray-200';
                          let tagText = 'Aguardando início';
                          if (entrega.status === 'DELIVERED') {
                            tagClass = 'bg-green-50 text-green-700 border border-green-100';
                            tagText = `Entregue às ${horaFim}`;
                          } else if (entrega.status === 'CANCELED') {
                            tagClass = 'bg-red-50 text-red-700 border border-red-100';
                            tagText = 'Cancelada';
                          } else if (entrega.status === 'POSTPONED') {
                            tagClass = 'bg-orange-50 text-orange-700 border border-orange-100';
                            tagText = 'Adiada';
                          } else if (entrega.status === 'IN_TRANSIT' && entrega.startedAt) {
                            tagClass = 'bg-blue-50 text-blue-700 border border-blue-100';
                            tagText = 'Em rota';
                          }

                          return (
                            <div
                              key={entrega.id}
                              className={`flex flex-wrap justify-between items-center gap-2 text-sm p-2 rounded transition-colors group cursor-pointer ${
                                selectedDeliveryId === entrega.id
                                  ? 'bg-blue-50 ring-1 ring-blue-200'
                                  : 'hover:bg-blue-50/50'
                              }`}
                              onClick={() =>
                                setSelectedDeliveryId(
                                  selectedDeliveryId === entrega.id ? null : entrega.id,
                                )
                              }
                            >
                              <div className="flex items-center gap-3">
                                <span className="font-bold text-gray-300 w-4">{idx + 1}.</span>
                                <div className="flex items-center flex-wrap gap-1.5">
                                  <span className="font-semibold text-gray-700 capitalize">
                                    {entrega.customer.name}
                                  </span>
                                  <span className="text-[11px] text-gray-400">
                                    ({entrega.customer.neighborhood})
                                  </span>
                                  <OriginBadge origin={entrega.origin} />
                                  {showMarketTags && <MarketBadge name={entrega.market?.name} />}
                                  <VehicleBadge vehicle={entrega.vehicle} />
                                  {summary.postponeCount > 0 && (
                                    <span className="inline-flex items-center gap-1 font-semibold bg-orange-50 text-orange-800 border border-orange-200 px-1.5 py-0.5 rounded-full text-[10px]">
                                      <AlertTriangle size={10} /> {summary.postponeCount} tentativa(s)
                                    </span>
                                  )}
                                  {summary.wasReassigned && (
                                    <span
                                      title={summary.lastReassignmentReason ?? undefined}
                                      className="inline-flex items-center gap-1 font-semibold bg-indigo-50 text-[#1A4B9F] border border-indigo-200 px-1.5 py-0.5 rounded-full text-[10px]"
                                    >
                                      <RefreshCw size={10} /> Reatribuída
                                    </span>
                                  )}
                                  {isFromPreviousDay && (
                                    <span className="font-semibold bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded-full text-[10px]">
                                      Dia {formatShortDate(entrega.createdAt)} ·{' '}
                                      {formatTime(entrega.createdAt)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <PaymentChips delivery={entrega} />
                                {entrega.assignedAt && (
                                  <span className="text-[10px] font-semibold px-2 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-100">
                                    Atribuída às {formatTime(entrega.assignedAt)}
                                  </span>
                                )}
                                {horaInicio && (
                                  <span className="text-[10px] font-semibold px-2 py-1 rounded-md bg-indigo-50 text-[#1A4B9F] border border-indigo-100">
                                    Iniciada às {horaInicio}
                                  </span>
                                )}
                                <span className={`text-[10px] font-bold px-2 py-1 rounded-md ${tagClass}`}>
                                  {tagText}
                                </span>
                                <button
                                  type="button"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    goToDetails(entrega.id);
                                  }}
                                  className="text-[10px] font-bold px-2 py-1 rounded-md text-[#1A4B9F] bg-white border border-blue-200 hover:bg-blue-50 transition-colors"
                                >
                                  Detalhes ›
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showHistoryModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl overflow-hidden flex flex-col h-[85vh]">
            <div className="bg-[#1A4B9F] text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Calendar size={18} /> Histórico de Entregas
              </h3>
              <button onClick={closeHistoryModal} className="text-blue-200 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="p-4 bg-gray-50 border-b border-gray-100 shrink-0">
              <form onSubmit={fetchHistory} className="flex flex-col sm:flex-row gap-3 items-end">
                <div className="flex-1 w-full">
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Data Inicial
                  </label>
                  <input
                    type="date"
                    value={filters.startDate}
                    onChange={(e) => updateFilter('startDate', e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-sm outline-none focus:border-[#1A4B9F]"
                  />
                </div>
                <div className="flex-1 w-full">
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Data Final
                  </label>
                  <input
                    type="date"
                    value={filters.endDate}
                    onChange={(e) => updateFilter('endDate', e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-sm outline-none focus:border-[#1A4B9F]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingHistory}
                  className="bg-[#1A4B9F] text-white px-6 py-2 rounded-lg text-sm font-bold shadow hover:bg-blue-800 disabled:opacity-50 h-[38px] w-full sm:w-auto"
                >
                  {loadingHistory ? 'Buscando...' : 'Filtrar'}
                </button>
                <button
                  type="button"
                  onClick={() => applyFiltersToDashboard(filters)}
                  className="bg-green-600 text-white px-5 py-2 rounded-lg text-sm font-bold shadow hover:bg-green-700 h-[38px] w-full sm:w-auto"
                >
                  Aplicar na tela principal
                </button>
              </form>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Origem</label>
                  <select
                    value={filters.origin}
                    onChange={(e) => updateFilter('origin', e.target.value as 'ALL' | OrderOrigin)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-[#1A4B9F]"
                  >
                    <option value="ALL">Todas (Loja e Delivery)</option>
                    <option value="STORE">Loja</option>
                    <option value="DELIVERY">Delivery</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Motorista
                  </label>
                  <select
                    value={filters.driver}
                    onChange={(e) => updateFilter('driver', e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-[#1A4B9F]"
                  >
                    <option value="ALL">Todos</option>
                    <option value="NONE">Sem motorista</option>
                    {historyDrivers.map(([driverId, driverName]) => (
                      <option key={driverId} value={driverId}>
                        {driverName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Situação</label>
                  <select
                    value={filters.status}
                    onChange={(e) => updateFilter('status', e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-[#1A4B9F]"
                  >
                    <option value="ALL">Todas</option>
                    <option value="PENDING">Pendentes</option>
                    <option value="IN_TRANSIT">Em andamento</option>
                    <option value="POSTPONED">Adiadas</option>
                    <option value="DELIVERED">Entregues</option>
                    <option value="CANCELED">Canceladas</option>
                  </select>
                </div>
              </div>

              <div className="mt-3 relative">
                <Search size={16} className="absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar por cliente, motorista, veículo, placa ou bairro nos resultados abaixo..."
                  value={filters.search}
                  onChange={(e) => updateFilter('search', e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2 pl-9 text-sm outline-none focus:border-[#1A4B9F]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-0">
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-white sticky top-0 shadow-sm">
                  <tr className="text-gray-400 border-b border-gray-100 text-[11px] uppercase">
                    <th className="p-4 font-medium">Data</th>
                    <th className="p-4 font-medium">Origem</th>
                    <th className="p-4 font-medium">Cliente</th>
                    {showMarketTags && <th className="p-4 font-medium">Mercado</th>}
                    <th className="p-4 font-medium">Local</th>
                    <th className="p-4 font-medium">Motorista</th>
                    <th className="p-4 font-medium">Veículo</th>
                    <th className="p-4 font-medium">Pagamento</th>
                    <th className="p-4 font-medium">Status</th>
                    <th className="p-4 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="text-gray-700">
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td
                        colSpan={showMarketTags ? 10 : 9}
                        className="p-8 text-center text-gray-400 text-sm"
                      >
                        Nenhuma entrega encontrada para este período.
                      </td>
                    </tr>
                  )}
                  {filteredHistory.map((h) => {
                    const summary = getProcessSummary(h.attempts);
                    return (
                      <tr
                        key={h.id}
                        onClick={() => goToDetails(h.id, true)}
                        className="border-b border-gray-50 hover:bg-gray-50 transition-colors cursor-pointer"
                      >
                        <td className="p-4 font-medium text-gray-600">
                          {formatDate(h.createdAt)}{' '}
                          <span className="text-[10px] ml-1">{formatTime(h.createdAt)}</span>
                        </td>
                        <td className="p-4">
                          <OriginBadge origin={h.origin} />
                        </td>
                        <td className="p-4 font-semibold text-gray-800 capitalize">
                          <div className="flex items-center gap-1.5">
                            <span>{h.customer.name}</span>
                            {summary.postponeCount > 0 && (
                              <span
                                title={`${summary.postponeCount} tentativa(s) adiada(s)`}
                                className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200"
                              >
                                <AlertTriangle size={10} /> {summary.postponeCount}
                              </span>
                            )}
                            {summary.wasReassigned && (
                              <span
                                title={summary.lastReassignmentReason ?? 'Reatribuída'}
                                className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-50 text-[#1A4B9F] border border-indigo-200"
                              >
                                <RefreshCw size={10} />
                              </span>
                            )}
                          </div>
                        </td>
                        {showMarketTags && (
                          <td className="p-4">
                            <MarketBadge name={h.market?.name} />
                          </td>
                        )}
                        <td className="p-4 text-gray-500">{h.customer.neighborhood}</td>
                        <td className="p-4 text-gray-600">{h.driver?.name || '-'}</td>
                        <td className="p-4">
                          {h.vehicle ? (
                            <VehicleBadge vehicle={h.vehicle} />
                          ) : (
                            <span className="text-gray-400">-</span>
                          )}
                        </td>
                        <td className="p-4">
                          <PaymentChips delivery={h} />
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {h.assignedAt && (
                              <span className="text-[10px] font-semibold px-2 py-1 rounded-md bg-amber-50 text-amber-800">
                                Atribuída às {formatTime(h.assignedAt)}
                              </span>
                            )}
                            {h.startedAt && (
                              <span className="text-[10px] font-semibold px-2 py-1 rounded-md bg-indigo-50 text-[#1A4B9F]">
                                Iniciada às {formatTime(h.startedAt)}
                              </span>
                            )}
                            {h.status === 'DELIVERED' ? (
                              <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-green-50 text-green-700">
                                Entregue às {formatTime(h.finishedAt)}
                              </span>
                            ) : h.status === 'CANCELED' ? (
                              <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-red-50 text-red-700">
                                Cancelada
                              </span>
                            ) : h.status === 'POSTPONED' ? (
                              <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-orange-50 text-orange-700">
                                Adiada
                              </span>
                            ) : h.status === 'IN_TRANSIT' && h.startedAt ? (
                              <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-blue-50 text-blue-700">
                                Em rota
                              </span>
                            ) : h.status === 'IN_TRANSIT' ? (
                              <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-orange-50 text-orange-700">
                                Aguardando saída
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-gray-100 text-gray-600">
                                Pendente
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-4 text-gray-300">
                          <ChevronRight size={16} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="bg-white border-t border-gray-100 p-3 shrink-0 flex justify-between items-center text-xs text-gray-500 font-semibold flex-wrap gap-2">
              <span>Mostrando {filteredHistory.length} entregas</span>
              <span className="flex items-center gap-4 flex-wrap justify-end">
                <span className="text-green-700">Já pagas: {formatBRL(totalPaid)}</span>
                <span className="text-[#E65100]">A cobrar: {formatBRL(totalToCollect)}</span>
                <span className="text-gray-800">Total: {formatBRL(totalPaid + totalToCollect)}</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {showVehicleModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-slate-700 text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Car size={18} /> Gerenciar Veículos
              </h3>
              <button
                onClick={() => {
                  setShowVehicleModal(false);
                  cancelEditVehicle();
                }}
                className="text-slate-300 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex flex-col md:flex-row overflow-hidden">
              <div className="w-full md:w-2/5 p-5 border-r border-gray-100 bg-gray-50 overflow-y-auto">
                <h4 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2">
                  {editingVehicleId ? (
                    <Pencil size={16} className="text-slate-700" />
                  ) : (
                    <Car size={16} className="text-slate-700" />
                  )}
                  {editingVehicleId ? 'Editar Veículo' : 'Novo Veículo'}
                </h4>
                <form onSubmit={handleSaveVehicle} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Modelo / Nome *
                    </label>
                    <input
                      required
                      type="text"
                      value={vehicleForm.name}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, name: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-slate-700 text-sm"
                      placeholder="Ex.: Fiat Fiorino Branca"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Placa *
                    </label>
                    <input
                      required
                      type="text"
                      maxLength={8}
                      value={vehicleForm.plate}
                      onChange={(e) =>
                        setVehicleForm({
                          ...vehicleForm,
                          plate: e.target.value.toUpperCase().replace(/\s+/g, ''),
                        })
                      }
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-slate-700 text-sm font-semibold uppercase tracking-wider"
                      placeholder="Ex.: ABC1D23 ou ABC-1234"
                    />
                    <p className="text-[11px] text-gray-400 mt-1">
                      Veículos ficam disponíveis para todos os mercados.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={loadingVehicle}
                      className="flex-1 bg-slate-700 text-white font-bold text-sm py-3 rounded-lg shadow-sm hover:bg-slate-800 transition-colors disabled:opacity-50"
                    >
                      {loadingVehicle
                        ? 'Salvando...'
                        : editingVehicleId
                          ? 'Salvar Alterações'
                          : 'Cadastrar Veículo'}
                    </button>
                    {editingVehicleId && (
                      <button
                        type="button"
                        onClick={cancelEditVehicle}
                        className="px-4 text-sm font-semibold text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="w-full md:w-3/5 p-5 overflow-y-auto bg-white flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                  <h4 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                    <Shield size={16} className="text-slate-700" /> Veículos Cadastrados (
                    {filteredVehicles.length})
                  </h4>
                  {vehicleSearch && (
                    <button
                      type="button"
                      onClick={() => setVehicleSearch('')}
                      className="text-xs font-semibold text-slate-700 hover:underline"
                    >
                      Limpar busca
                    </button>
                  )}
                </div>

                <div className="relative mb-4">
                  <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Buscar por modelo ou placa..."
                    value={vehicleSearch}
                    onChange={(e) => setVehicleSearch(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-2 pl-8 text-xs outline-none focus:border-slate-700"
                  />
                </div>

                {loadingVehiclesList ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="animate-spin text-slate-700" size={26} />
                  </div>
                ) : filteredVehicles.length === 0 ? (
                  <p className="text-sm text-gray-400">
                    {vehicles.length === 0
                      ? 'Nenhum veículo cadastrado.'
                      : 'Nenhum veículo encontrado para essa busca.'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {filteredVehicles.map((v) => (
                      <div
                        key={v.id}
                        className={`border rounded-lg p-3 transition-colors ${
                          editingVehicleId === v.id
                            ? 'border-slate-500 bg-slate-50'
                            : v.active
                              ? 'border-gray-200'
                              : 'border-gray-200 bg-gray-50 opacity-70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-gray-800 text-sm flex items-center gap-2 flex-wrap">
                              <span>{v.name}</span>
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 tracking-wider">
                                {v.plate}
                              </span>
                              {!v.active && (
                                <span className="text-[10px] font-bold bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full">
                                  Desativado
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-gray-500 mt-1">
                              {v._count?.deliveries ?? 0} entrega(s) vinculada(s)
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditVehicle(v)}
                              className="p-1.5 text-gray-400 hover:text-slate-700"
                              title="Editar veículo"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleVehicle(v)}
                              className="text-[11px] font-semibold px-2 py-1 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
                            >
                              {v.active ? 'Desativar' : 'Ativar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteVehicle(v)}
                              className="p-1.5 text-red-400 hover:text-red-600"
                              title="Excluir veículo"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {showMarketModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-indigo-600 text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Store size={18} /> Gerenciar Mercados
              </h3>
              <button
                onClick={() => setShowMarketModal(false)}
                className="text-indigo-200 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex flex-col md:flex-row overflow-hidden">
              <div className="w-full md:w-2/5 p-5 border-r border-gray-100 bg-gray-50 overflow-y-auto">
                <h4 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2">
                  {editingMarketId ? (
                    <Pencil size={16} className="text-indigo-600" />
                  ) : (
                    <Store size={16} className="text-indigo-600" />
                  )}
                  {editingMarketId ? 'Editar Mercado' : 'Novo Mercado'}
                </h4>
                <form onSubmit={handleSaveMarket} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Nome *</label>
                    <input
                      required
                      type="text"
                      value={marketForm.name}
                      onChange={(e) => setMarketForm({ ...marketForm, name: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-indigo-600 text-sm"
                      placeholder="Ex.: PreçoBom Centro"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Endereço (opcional)
                    </label>
                    <input
                      type="text"
                      value={marketForm.address}
                      onChange={(e) => setMarketForm({ ...marketForm, address: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-indigo-600 text-sm"
                      placeholder="Rua, número, bairro"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Latitude *
                      </label>
                      <input
                        required
                        type="text"
                        inputMode="decimal"
                        value={marketForm.latitude}
                        onChange={(e) => setMarketForm({ ...marketForm, latitude: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-indigo-600 text-sm"
                        placeholder="-24.4965"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Longitude *
                      </label>
                      <input
                        required
                        type="text"
                        inputMode="decimal"
                        value={marketForm.longitude}
                        onChange={(e) => setMarketForm({ ...marketForm, longitude: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-indigo-600 text-sm"
                        placeholder="-47.8423"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={useMyLocation}
                    disabled={locating}
                    className="w-full flex items-center justify-center gap-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-100 py-2 rounded-lg transition-colors disabled:opacity-50"
                  >
                    <Crosshair size={14} />{' '}
                    {locating ? 'Buscando localização...' : 'Usar minha localização atual'}
                  </button>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Raio da cerca virtual (metros)
                    </label>
                    <input
                      required
                      type="number"
                      min={10}
                      max={2000}
                      value={marketForm.radiusMeters}
                      onChange={(e) =>
                        setMarketForm({ ...marketForm, radiusMeters: e.target.value })
                      }
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-indigo-600 text-sm"
                    />
                    <p className="text-[11px] text-gray-400 mt-1">
                      O motorista conta como "no mercado" dentro deste raio.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={loadingMarket}
                      className="flex-1 bg-indigo-600 text-white font-bold text-sm py-3 rounded-lg shadow-sm hover:bg-indigo-700 transition-colors disabled:opacity-50"
                    >
                      {loadingMarket
                        ? 'Salvando...'
                        : editingMarketId
                          ? 'Salvar Alterações'
                          : 'Cadastrar Mercado'}
                    </button>
                    {editingMarketId && (
                      <button
                        type="button"
                        onClick={cancelEditMarket}
                        className="px-4 text-sm font-semibold text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="w-full md:w-3/5 p-5 overflow-y-auto bg-white">
                <h4 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2">
                  <Shield size={16} className="text-indigo-600" /> Mercados Cadastrados
                </h4>
                {markets.length === 0 && (
                  <p className="text-sm text-gray-400">Nenhum mercado cadastrado.</p>
                )}
                <div className="space-y-3">
                  {markets.map((m) => (
                    <div
                      key={m.id}
                      className={`border rounded-lg p-3 ${
                        m.active ? 'border-gray-200' : 'border-gray-200 bg-gray-50 opacity-70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-gray-800 text-sm flex items-center gap-2">
                            {m.name}
                            {!m.active && (
                              <span className="text-[10px] font-bold bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full">
                                Desativado
                              </span>
                            )}
                          </p>
                          {m.address && <p className="text-xs text-gray-500">{m.address}</p>}
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            {m.latitude.toFixed(5)}, {m.longitude.toFixed(5)} · raio{' '}
                            {m.radiusMeters} m
                          </p>
                          <p className="text-[11px] text-gray-500 mt-1">
                            {m._count?.users ?? 0} caixa(s) · {m._count?.customers ?? 0} cliente(s)
                            · {m._count?.deliveries ?? 0} entrega(s)
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => startEditMarket(m)}
                            className="p-1.5 text-gray-400 hover:text-indigo-600"
                            title="Editar"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() => handleToggleMarket(m)}
                            className="text-[11px] font-semibold px-2 py-1 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
                          >
                            {m.active ? 'Desativar' : 'Ativar'}
                          </button>
                          <button
                            onClick={() => handleDeleteMarket(m)}
                            className="p-1.5 text-red-400 hover:text-red-600"
                            title="Excluir"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCustomerModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col h-[85vh]">
            <div className="bg-amber-600 text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <User size={18} /> Gerenciar Clientes
              </h3>
              <button
                onClick={() => {
                  setShowCustomerModal(false);
                  setEditingCustomer(null);
                }}
                className="text-amber-100 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 bg-gray-50 border-b border-gray-100 shrink-0 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-2.5 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Buscar por nome, telefone, bairro ou rua..."
                    value={customerFilters.search}
                    onChange={(e) =>
                      setCustomerFilters((prev) => ({ ...prev, search: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2 pl-9 text-sm bg-white outline-none focus:border-amber-600"
                  />
                </div>
                <select
                  value={customerFilters.marketId}
                  onChange={(e) =>
                    setCustomerFilters((prev) => ({ ...prev, marketId: e.target.value }))
                  }
                  className="w-full border border-gray-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-amber-600"
                >
                  <option value="ALL">Todos os mercados</option>
                  <option value="NONE">Sem mercado vinculado</option>
                  {markets.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.active ? '' : ' (desativado)'}
                    </option>
                  ))}
                </select>
                <select
                  value={customerFilters.type}
                  onChange={(e) =>
                    setCustomerFilters((prev) => ({ ...prev, type: e.target.value }))
                  }
                  className="w-full border border-gray-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-amber-600"
                >
                  <option value="ALL">Todos os tipos (Urbano e Rural)</option>
                  <option value="URBAN">Somente Urbano</option>
                  <option value="RURAL">Somente Sítio / Zona Rural</option>
                </select>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {loadingCustomers ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="animate-spin text-amber-600" size={30} />
                </div>
              ) : (
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-white sticky top-0 shadow-sm">
                    <tr className="text-gray-400 border-b border-gray-100 text-[11px] uppercase">
                      <th className="p-4 font-medium">Cliente</th>
                      <th className="p-4 font-medium">Telefone</th>
                      <th className="p-4 font-medium">Endereço / Bairro</th>
                      <th className="p-4 font-medium">Mercado</th>
                      <th className="p-4 font-medium text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="text-gray-700">
                    {filteredCustomers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-gray-400 text-sm">
                          Nenhum cliente encontrado com esses filtros.
                        </td>
                      </tr>
                    )}
                    {filteredCustomers.map((c) => (
                      <tr
                        key={c.id}
                        className={`border-b border-gray-50 transition-colors ${
                          editingCustomer?.id === c.id ? 'bg-amber-50/70' : 'hover:bg-gray-50'
                        }`}
                      >
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-gray-800 capitalize">{c.name}</span>
                            {c.isRural && (
                              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">
                                <Sprout size={10} /> SÍTIO
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-4 text-gray-500 text-xs">{c.phone || '-'}</td>
                        <td className="p-4 text-gray-600 text-xs whitespace-normal max-w-[260px]">
                          {[c.neighborhood, [c.street, c.number].filter(Boolean).join(', ')]
                            .filter(Boolean)
                            .join(' — ') || '-'}
                        </td>
                        <td className="p-4 text-xs">
                          {c.market?.name ? (
                            <MarketBadge name={c.market.name} />
                          ) : (
                            <span className="text-gray-400">Compartilhado</span>
                          )}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEditCustomer(c)}
                              className="text-gray-400 hover:text-amber-600 transition-colors"
                              title="Editar cliente"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomer(c)}
                              disabled={deletingCustomerId === c.id}
                              className="text-red-400 hover:text-red-600 transition-colors disabled:opacity-40"
                              title="Excluir cliente"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="bg-white border-t border-gray-100 p-3 shrink-0 flex justify-between items-center text-xs text-gray-500 font-semibold">
              <span>
                Mostrando {filteredCustomers.length} de {customersList.length} clientes
              </span>
              {(customerFilters.search ||
                customerFilters.marketId !== 'ALL' ||
                customerFilters.type !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => setCustomerFilters({ search: '', marketId: 'ALL', type: 'ALL' })}
                  className="text-amber-700 hover:underline"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {editingCustomer && (
        <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]">
            <div className="bg-amber-600 text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Pencil size={17} /> Editar Cliente
              </h3>
              <button
                type="button"
                onClick={cancelEditCustomer}
                className="text-amber-100 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="p-5 space-y-4 overflow-y-auto">
              <button
                type="button"
                onClick={() =>
                  setCustomerEditForm((prev) => ({ ...prev, isRural: !prev.isRural }))
                }
                className={`w-full flex items-start gap-3 text-left p-3 rounded-lg border-2 transition-colors ${
                  customerEditForm.isRural
                    ? 'bg-amber-50 border-amber-400'
                    : 'bg-white border-gray-200 hover:bg-gray-50'
                }`}
              >
                <Sprout
                  size={20}
                  className={
                    customerEditForm.isRural ? 'text-amber-600 mt-0.5' : 'text-gray-400 mt-0.5'
                  }
                />
                <span className="flex-1">
                  <span
                    className={`block text-xs font-extrabold ${
                      customerEditForm.isRural ? 'text-amber-800' : 'text-gray-600'
                    }`}
                  >
                    {customerEditForm.isRural ? 'É SÍTIO / ZONA RURAL' : 'É sítio / zona rural?'}
                  </span>
                  <span className="block text-[11px] text-gray-500 leading-snug">
                    {customerEditForm.isRural
                      ? 'Rua e número ficam opcionais para este cliente.'
                      : 'Marque se o cliente mora em sítio ou zona rural sem endereço formal.'}
                  </span>
                </span>
                <span
                  className={`mt-0.5 w-9 h-5 rounded-full flex items-center px-0.5 transition-colors ${
                    customerEditForm.isRural
                      ? 'bg-amber-500 justify-end'
                      : 'bg-gray-300 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 bg-white rounded-full shadow" />
                </span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Nome *</label>
                  <input
                    required
                    type="text"
                    value={customerEditForm.name}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="Nome do cliente"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={customerEditForm.phone}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="(13) 99999-9999"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Bairro *</label>
                  <input
                    required
                    type="text"
                    value={customerEditForm.neighborhood}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, neighborhood: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="Bairro"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Mercado</label>
                  <select
                    value={customerEditForm.marketId}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, marketId: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-amber-600 text-sm"
                  >
                    <option value="">Compartilhado (sem mercado fixo)</option>
                    {markets.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {m.active ? '' : ' (desativado)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    {customerEditForm.isRural ? 'Rua / Estrada (opcional)' : 'Rua / Logradouro *'}
                  </label>
                  <input
                    required={!customerEditForm.isRural}
                    type="text"
                    value={customerEditForm.street}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, street: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="Nome da rua"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    {customerEditForm.isRural ? 'Número (opc.)' : 'Número *'}
                  </label>
                  <input
                    required={!customerEditForm.isRural}
                    type="text"
                    value={customerEditForm.number}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, number: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="123"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Ponto de Referência
                </label>
                <input
                  type="text"
                  value={customerEditForm.reference}
                  onChange={(e) =>
                    setCustomerEditForm((prev) => ({ ...prev, reference: e.target.value }))
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                  placeholder="Próximo à praça, portão azul..."
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={cancelEditCustomer}
                  disabled={savingCustomer}
                  className="flex-1 py-3 rounded-lg border border-gray-300 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCustomer}
                  className="flex-1 bg-amber-600 text-white font-bold text-sm py-3 rounded-lg shadow-sm hover:bg-amber-700 transition-colors disabled:opacity-50"
                >
                  {savingCustomer ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showUserModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-[#1A4B9F] text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Users size={18} /> Gerenciar Equipe
              </h3>
              <button
                onClick={() => {
                  setShowUserModal(false);
                  cancelEditUser();
                }}
                className="text-blue-200 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex flex-col md:flex-row h-full overflow-hidden">
              <div className="w-full md:w-1/3 p-5 border-r border-gray-100 bg-gray-50 overflow-y-auto">
                <h4 className="text-sm font-bold text-gray-800 mb-4 flex items-center gap-2">
                  {editingUserId ? (
                    <Pencil size={16} className="text-[#1A4B9F]" />
                  ) : (
                    <UserPlus size={16} className="text-[#1A4B9F]" />
                  )}
                  {editingUserId ? 'Editar Usuário' : 'Novo Usuário'}
                </h4>
                <form onSubmit={handleSaveUser} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Nome Completo *
                    </label>
                    <input
                      required
                      type="text"
                      value={newUser.name}
                      onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                      placeholder="Nome do funcionário"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      E-mail de Acesso *
                    </label>
                    <input
                      required
                      type="email"
                      value={newUser.email}
                      onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                      placeholder="email@precobom.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      {editingUserId ? 'Nova Senha (opcional)' : 'Senha de Acesso *'}
                    </label>
                    <input
                      required={!editingUserId}
                      type="password"
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                      placeholder={
                        editingUserId ? 'Deixe em branco para manter' : 'Digite uma senha segura'
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Cargo / Função *
                    </label>
                    <select
                      value={newUser.role}
                      onChange={(e) => handleChangeRole(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                    >
                      <option value="MOTORISTA">Motorista (App Mobile)</option>
                      <option value="CAIXA">Caixa (PWA)</option>
                      <option value="ADMIN">Administrador (PWA)</option>
                    </select>
                    {newUser.role === 'MOTORISTA' && (
                      <p className="text-[11px] text-gray-400 mt-1">
                        Motoristas atendem todos os mercados.
                      </p>
                    )}
                  </div>
                  {newUser.role === 'CAIXA' && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Mercado do Caixa *
                      </label>
                      <select
                        required
                        value={newUser.marketId}
                        onChange={(e) => setNewUser({ ...newUser, marketId: e.target.value })}
                        className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                      >
                        <option value="" disabled>
                          Selecione o mercado
                        </option>
                        {activeMarkets.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      {activeMarkets.length === 0 && (
                        <p className="text-[11px] text-red-500 mt-1">
                          Cadastre um mercado antes (botão "Mercados").
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={loadingUser}
                      className="flex-1 bg-[#1A4B9F] text-white font-bold text-sm py-3 rounded-lg shadow-sm hover:bg-blue-800 active:bg-blue-900 transition-colors disabled:opacity-50"
                    >
                      {loadingUser
                        ? 'Salvando...'
                        : editingUserId
                          ? 'Salvar Alterações'
                          : 'Cadastrar Usuário'}
                    </button>
                    {editingUserId && (
                      <button
                        type="button"
                        onClick={cancelEditUser}
                        className="px-4 text-sm font-semibold text-gray-600 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="w-full md:w-2/3 p-5 overflow-y-auto bg-white flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                  <h4 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                    <Shield size={16} className="text-[#1A4B9F]" /> Usuários Cadastrados (
                    {filteredUsers.length})
                  </h4>
                  {(userFilters.search ||
                    userFilters.role !== 'ALL' ||
                    userFilters.marketId !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => setUserFilters({ search: '', role: 'ALL', marketId: 'ALL' })}
                      className="text-xs font-semibold text-[#1A4B9F] hover:underline"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Buscar nome ou e-mail..."
                      value={userFilters.search}
                      onChange={(e) =>
                        setUserFilters((prev) => ({ ...prev, search: e.target.value }))
                      }
                      className="w-full border border-gray-300 rounded-lg p-2 pl-8 text-xs outline-none focus:border-[#1A4B9F]"
                    />
                  </div>
                  <select
                    value={userFilters.role}
                    onChange={(e) => setUserFilters((prev) => ({ ...prev, role: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs bg-white outline-none focus:border-[#1A4B9F]"
                  >
                    <option value="ALL">Todas as funções</option>
                    <option value="ADMIN">Administrador</option>
                    <option value="CASHIER">Caixa</option>
                    <option value="DRIVER">Motorista</option>
                  </select>
                  <select
                    value={userFilters.marketId}
                    onChange={(e) =>
                      setUserFilters((prev) => ({ ...prev, marketId: e.target.value }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2 text-xs bg-white outline-none focus:border-[#1A4B9F]"
                  >
                    <option value="ALL">Todos os mercados</option>
                    <option value="NONE">Sem mercado / Rede toda</option>
                    {markets.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {m.active ? '' : ' (desativado)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left text-sm whitespace-nowrap">
                    <thead>
                      <tr className="text-gray-400 border-b border-gray-100 text-[11px] uppercase">
                        <th className="pb-3 font-medium">Nome</th>
                        <th className="pb-3 font-medium">E-mail</th>
                        <th className="pb-3 font-medium">Cargo</th>
                        <th className="pb-3 font-medium">Mercado</th>
                        <th className="pb-3 font-medium text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="text-gray-700">
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-gray-400 text-sm">
                            Nenhum usuário encontrado.
                          </td>
                        </tr>
                      )}
                      {filteredUsers.map((u) => (
                        <tr
                          key={u.id}
                          className={`border-b border-gray-50 transition-colors ${
                            editingUserId === u.id ? 'bg-blue-50/70' : 'hover:bg-gray-50'
                          }`}
                        >
                          <td className="py-3 font-semibold text-gray-800 capitalize">{u.name}</td>
                          <td className="py-3 text-gray-500">{u.email}</td>
                          <td className="py-3">
                            <span
                              className={`text-[10px] font-bold px-2 py-1 rounded-md ${
                                normalizeUserRole(u.role) === 'ADMIN'
                                  ? 'bg-purple-50 text-purple-700'
                                  : normalizeUserRole(u.role) === 'CASHIER'
                                    ? 'bg-blue-50 text-blue-700'
                                    : 'bg-orange-50 text-orange-700'
                              }`}
                            >
                              {getRoleLabel(u.role)}
                            </span>
                          </td>
                          <td className="py-3 text-gray-500 text-xs">
                            {normalizeUserRole(u.role) === 'CASHIER'
                              ? u.market?.name ?? <span className="text-red-500">Sem mercado</span>
                              : normalizeUserRole(u.role) === 'DRIVER'
                                ? 'Todos'
                                : '-'}
                          </td>
                          <td className="py-3">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => startEditUser(u)}
                                className="text-gray-400 hover:text-[#1A4B9F] transition-colors"
                                title="Editar usuário"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                onClick={() => handleDeleteUser(u.id)}
                                className="text-red-400 hover:text-red-600 transition-colors"
                                title="Excluir usuário"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
