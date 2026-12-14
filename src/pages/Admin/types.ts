import axios from "axios";

export type OrderOrigin = "STORE" | "DELIVERY";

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
  latitude?: number | null;
  longitude?: number | null;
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
  customer: {
    name: string;
    neighborhood: string;
    street?: string;
    number?: string;
    latitude?: number | null;
    longitude?: number | null;
  };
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
  origin: "ALL" | OrderOrigin;
  search: string;
}

export interface DashboardDriver {
  id: string;
  name: string;
  status: "EM_ROTA" | "VOLTANDO" | "NO_MERCADO" | "INDEFINIDO";
  queuedCount?: number;
  openTripLeftAt?: string | null;
  connectionStatus: "ONLINE" | "SINAL_PERDIDO" | "DESCONECTADO";
  currentDelivery: DashboardDelivery | null;
  currentMarket?: { id: string; name: string | null } | null;
  lastLocation: {
    latitude: number;
    longitude: number;
    at: string | null;
  } | null;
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

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  marketId?: string | null;
  market?: { id: string; name: string } | null;
}

export interface AdminCustomer {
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

export interface MarketForm {
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  radiusMeters: string;
}

export interface VehicleForm {
  name: string;
  plate: string;
}

export interface UserForm {
  name: string;
  email: string;
  password: string;
  role: string;
  marketId: string;
}

export interface CustomerEditForm {
  name: string;
  phone: string;
  neighborhood: string;
  street: string;
  number: string;
  reference: string;
  isRural: boolean;
  marketId: string;
}

export interface DashboardData {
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

export const MARKET_KEY = "@PrecoBom:adminMarket";

export const emptyMarketForm = (): MarketForm => ({
  name: "",
  address: "",
  latitude: "",
  longitude: "",
  radiusMeters: "50",
});

export const emptyVehicleForm = (): VehicleForm => ({
  name: "",
  plate: "",
});

export const emptyUserForm = (): UserForm => ({
  name: "",
  email: "",
  password: "",
  role: "MOTORISTA",
  marketId: "",
});

export const emptyCustomerEditForm = (): CustomerEditForm => ({
  name: "",
  phone: "",
  neighborhood: "",
  street: "",
  number: "",
  reference: "",
  isRural: false,
  marketId: "",
});

export const getOrderOrigin = (origin?: OrderOrigin): OrderOrigin =>
  origin === "DELIVERY" ? "DELIVERY" : "STORE";

export const getProcessSummary = (attempts?: DashboardDeliveryAttempt[]) => {
  const list = [...(attempts ?? [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const postpones = list.filter((a) => a.action === "POSTPONED");
  const reassignments = list.filter((a) => a.action === "REASSIGNED");
  const lastPostpone = postpones[postpones.length - 1] ?? null;
  const lastReassignment = reassignments[reassignments.length - 1] ?? null;
  const fallbackDriver =
    [...list].reverse().find((a) => a.driver)?.driver ?? null;
  return {
    postponeCount: postpones.length,
    wasReassigned: reassignments.length > 0,
    lastReassignmentReason: lastReassignment?.reason ?? null,
    lastPostponeReason: lastPostpone?.reason ?? null,
    lastPostponeDriver: lastPostpone
      ? (lastPostpone.driver ?? fallbackDriver)
      : null,
    lastPostponeAt: lastPostpone?.createdAt ?? null,
  };
};

export const getErrorMessage = (error: unknown, fallback: string) => {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error || fallback;
  }
  return fallback;
};

export const isSameDay = (isoString: string, nowMs: number) =>
  new Date(isoString).toDateString() === new Date(nowMs).toDateString();

export const formatShortDate = (isoString: string) =>
  new Date(isoString).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  });

export const formatInputDateLabel = (ymd: string) => {
  if (!ymd) return "-";
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

export const formatTime = (isoString?: string | null) => {
  if (!isoString) return "-";
  return new Date(isoString).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const formatTimeWithDate = (
  isoString?: string | null,
  nowMs?: number,
) => {
  if (!isoString) return "-";
  const time = formatTime(isoString);
  if (nowMs && !isSameDay(isoString, nowMs)) {
    return `${formatShortDate(isoString)} · ${time}`;
  }
  return time;
};

export const formatDate = (isoString: string) =>
  new Date(isoString).toLocaleDateString("pt-BR");

export const formatLongToday = (nowMs: number) => {
  const formatted = new Date(nowMs).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

export const formatCompactToday = (nowMs: number) => {
  const day = new Date(nowMs).getDate();
  const month = new Date(nowMs)
    .toLocaleDateString("pt-BR", { month: "short" })
    .replace(".", "");
  return `Hoje, ${day} ${month}.`;
};

export const formatDuration = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
};

export const calcMinutesNumber = (
  start?: string | null,
  end?: string | null | number,
) => {
  if (!start) return 0;
  const endTime = end
    ? typeof end === "number"
      ? end
      : new Date(end).getTime()
    : Date.now();
  const diff = endTime - new Date(start).getTime();
  return Math.max(0, Math.round(diff / 60000));
};

export const getAvatarColor = (name: string) => {
  const colors = [
    "bg-[#1A4B9F]",
    "bg-[#E65100]",
    "bg-emerald-600",
    "bg-violet-600",
  ];
  return colors[name.charCodeAt(0) % colors.length];
};

export const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "M";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export const toInputDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const defaultHistoryFilters = (): HistoryFilters => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 7);
  return {
    startDate: toInputDate(start),
    endDate: toInputDate(end),
    driver: "ALL",
    status: "ALL",
    origin: "ALL",
    search: "",
  };
};

export const statusLabelMap: Record<string, string> = {
  ALL: "Todas",
  PENDING: "Pendentes",
  IN_TRANSIT: "Em andamento",
  POSTPONED: "Adiadas",
  DELIVERED: "Entregues",
  CANCELED: "Canceladas",
};

export const originLabelMap: Record<"ALL" | OrderOrigin, string> = {
  ALL: "Todas",
  STORE: "Loja",
  DELIVERY: "Delivery",
};

export const roleToFormValue = (role: string) => {
  if (role === "CASHIER" || role === "CAIXA") return "CAIXA";
  if (role === "DRIVER" || role === "MOTORISTA") return "MOTORISTA";
  return "ADMIN";
};

export const normalizeUserRole = (role: string) => {
  if (role === "CASHIER" || role === "CAIXA") return "CASHIER";
  if (role === "DRIVER" || role === "MOTORISTA") return "DRIVER";
  return "ADMIN";
};
