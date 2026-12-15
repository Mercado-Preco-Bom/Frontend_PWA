import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, MouseEvent as ReactMouseEvent } from "react";
import axios from "axios";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Package,
  CheckCircle2,
  Clock,
  Hourglass,
  Route,
  Loader2,
  WifiOff,
  AlertTriangle,
  Users,
  Calendar,
  Search,
  MapPin,
  ChevronRight,
  ChevronLeft,
  Store,
  User,
  Truck,
  RefreshCw,
  Car,
  LayoutGrid,
  SlidersHorizontal,
  Download,
  X,
  ArrowRight,
  Check,
  UserX,
} from "lucide-react";
import { DeliveryMap } from "../../components/ui/DeliveryMap";
import { formatBRL } from "../../utils/money";
import { MarketBadge } from "../../components/ui/MarketBadge";
import { AdminModals } from "./AdminModals";
import {
  MARKET_KEY,
  calcMinutesNumber,
  defaultHistoryFilters,
  emptyCustomerEditForm,
  emptyMarketForm,
  emptyUserForm,
  emptyVehicleForm,
  formatCompactToday,
  formatDuration,
  formatInputDateLabel,
  formatLongToday,
  formatShortDate,
  formatTime,
  formatTimeWithDate,
  getAvatarColor,
  getErrorMessage,
  getInitials,
  getOrderOrigin,
  getProcessSummary,
  isSameDay,
  originLabelMap,
  roleToFormValue,
  statusLabelMap,
} from "./types";
import type {
  AdminCustomer,
  AdminUser,
  AdminVehicle,
  CustomerEditForm,
  DashboardData,
  DashboardDelivery,
  DeliveryVehicle,
  HistoryFilters,
  Market,
  MarketForm,
  OrderOrigin,
  TripView,
  VehicleForm,
} from "./types";

export type {
  AdminVehicle,
  DashboardDelivery,
  DashboardDeliveryAttempt,
  DashboardDriver,
  DashboardTrip,
  DeliveryVehicle,
  HistoryFilters,
  Market,
  OrderOrigin,
  TripView,
} from "./types";

type TableTab = "DELIVERIES" | "TRIPS";
type QuickStatusFilter =
  | "ALL"
  | "UNASSIGNED"
  | "WAITING_START"
  | "IN_ROUTE"
  | "POSTPONED"
  | "DELIVERED"
  | "CANCELED";
type MapMode = "ALL" | "IN_ROUTE" | "WAITING" | "DELIVERED" | "SELECTED";

interface AdminLocationState {
  openHistory?: boolean;
  filters?: HistoryFilters;
  dashboardFilters?: HistoryFilters | null;
}

const ITEMS_PER_PAGE = 10;

const paymentMethodShort = (method?: string) => {
  if (method === "PIX") return "Pix";
  if (method === "CREDIT_CARD" || method === "DEBIT_CARD") return "Cartão";
  if (method === "CASH") return "Dinheiro";
  return method || "";
};

const getDeliveryStatusMeta = (d: DashboardDelivery) => {
  if (d.status === "CANCELED") {
    return {
      label: "Cancelada",
      dot: "bg-red-500",
      badge: "bg-red-50 text-red-700 border-red-200",
    };
  }
  if (d.status === "POSTPONED") {
    return {
      label: "Adiada",
      dot: "bg-orange-500",
      badge: "bg-orange-50 text-orange-800 border-orange-200",
    };
  }
  if (d.status === "DELIVERED") {
    return {
      label: "Finalizada",
      dot: "bg-emerald-500",
      badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (d.status === "IN_TRANSIT" && d.startedAt) {
    return {
      label: "Em rota",
      dot: "bg-[#1A4B9F]",
      badge: "bg-blue-50 text-[#1A4B9F] border-blue-200",
    };
  }
  if (d.status === "IN_TRANSIT") {
    return {
      label: "Aguardando saída",
      dot: "bg-amber-500",
      badge: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  return {
    label: "Sem motorista",
    dot: "bg-amber-500",
    badge: "bg-amber-50 text-amber-800 border-amber-200",
  };
};

function OriginTag({ origin }: { origin?: OrderOrigin }) {
  const resolved = getOrderOrigin(origin);
  if (resolved === "DELIVERY") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <Truck size={13} className="text-purple-600" /> Delivery
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
      <Store size={13} className="text-teal-600" /> Loja
    </span>
  );
}

function VehicleTag({ vehicle }: { vehicle?: DeliveryVehicle | null }) {
  if (!vehicle) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
      <Car size={10} /> {vehicle.name} · {vehicle.plate}
    </span>
  );
}

export function Admin() {
  const navigate = useNavigate();
  const location = useLocation();
  const initialLocationState = location.state as AdminLocationState | null;
  const restoredState = useRef(initialLocationState);

  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const tableSectionRef = useRef<HTMLDivElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef({
    isDown: false,
    startX: 0,
    startScrollLeft: 0,
    didDrag: false,
  });

  const [isDraggingTable, setIsDraggingTable] = useState(false);

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(
    null,
  );
  const [pinnedDeliveryIds, setPinnedDeliveryIds] = useState<string[]>([]);
  const [mapMode, setMapMode] = useState<MapMode>("ALL");
  const [focusedDriverId, setFocusedDriverId] = useState<string | null>(null);

  const [activeTableTab, setActiveTableTab] = useState<TableTab>("DELIVERIES");
  const [quickStatus, setQuickStatus] = useState<QuickStatusFilter>("ALL");
  const [tableSearch, setTableSearch] = useState("");
  const [showTableFilters, setShowTableFilters] = useState(false);
  const [tableDriverFilter, setTableDriverFilter] = useState("ALL");
  const [tableVehicleFilter, setTableVehicleFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  const [showUserModal, setShowUserModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(() =>
    Boolean(initialLocationState?.openHistory),
  );
  const [showCustomerModal, setShowCustomerModal] = useState(false);

  const [vehicles, setVehicles] = useState<AdminVehicle[]>([]);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [vehicleForm, setVehicleForm] =
    useState<VehicleForm>(emptyVehicleForm());
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [loadingVehicle, setLoadingVehicle] = useState(false);
  const [loadingVehiclesList, setLoadingVehiclesList] = useState(false);
  const [vehicleSearch, setVehicleSearch] = useState("");

  const [usersList, setUsersList] = useState<AdminUser[]>([]);
  const [newUser, setNewUser] = useState(emptyUserForm());
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userFilters, setUserFilters] = useState({
    search: "",
    role: "ALL",
    marketId: "ALL",
  });

  const [customersList, setCustomersList] = useState<AdminCustomer[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [deletingCustomerId, setDeletingCustomerId] = useState<string | null>(
    null,
  );
  const [editingCustomer, setEditingCustomer] = useState<AdminCustomer | null>(
    null,
  );
  const [customerEditForm, setCustomerEditForm] = useState<CustomerEditForm>(
    emptyCustomerEditForm(),
  );
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerFilters, setCustomerFilters] = useState({
    search: "",
    marketId: "ALL",
    type: "ALL",
  });

  const [markets, setMarkets] = useState<Market[]>([]);
  const [selectedMarket, setSelectedMarket] = useState<string>(
    () => localStorage.getItem(MARKET_KEY) || "ALL",
  );
  const [selectedOrigin, setSelectedOrigin] = useState<"ALL" | OrderOrigin>(
    () => initialLocationState?.dashboardFilters?.origin ?? "ALL",
  );
  const [showMarketModal, setShowMarketModal] = useState(false);
  const [marketForm, setMarketForm] = useState<MarketForm>(emptyMarketForm());
  const [editingMarketId, setEditingMarketId] = useState<string | null>(null);
  const [loadingMarket, setLoadingMarket] = useState(false);
  const [locating, setLocating] = useState(false);
  const [loadingUser, setLoadingUser] = useState(false);

  const [historyData, setHistoryData] = useState<DashboardDelivery[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(() =>
    Boolean(initialLocationState?.openHistory),
  );
  const [historyTouched, setHistoryTouched] = useState(false);
  const [filters, setFilters] = useState<HistoryFilters>(() => {
    const incoming =
      initialLocationState?.filters ?? initialLocationState?.dashboardFilters;
    return incoming
      ? { ...defaultHistoryFilters(), ...incoming }
      : defaultHistoryFilters();
  });
  const [dashboardFilters, setDashboardFilters] =
    useState<HistoryFilters | null>(() => {
      const incoming = initialLocationState?.dashboardFilters;
      return incoming ? { ...defaultHistoryFilters(), ...incoming } : null;
    });
  const [tripDriver, setTripDriver] = useState("ALL");

  const API_URL = import.meta.env.VITE_API_URL;
  const effectiveOrigin: "ALL" | OrderOrigin = dashboardFilters
    ? dashboardFilters.origin
    : selectedOrigin;

  const handleTableMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, select, textarea")) return;
    const container = tableScrollRef.current;
    if (!container) return;

    dragStateRef.current = {
      isDown: true,
      startX: e.pageX,
      startScrollLeft: container.scrollLeft,
      didDrag: false,
    };
    setIsDraggingTable(true);
  };

  const handleTableMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.isDown) return;
    const container = tableScrollRef.current;
    if (!container) return;

    const deltaX = e.pageX - state.startX;
    if (Math.abs(deltaX) > 6) {
      state.didDrag = true;
    }
    if (state.didDrag) {
      e.preventDefault();
      container.scrollLeft = state.startScrollLeft - deltaX;
    }
  };

  const handleTableMouseEnd = () => {
    if (!dragStateRef.current.isDown) return;
    dragStateRef.current.isDown = false;
    setIsDraggingTable(false);
    if (dragStateRef.current.didDrag) {
      window.setTimeout(() => {
        dragStateRef.current.didDrag = false;
      }, 0);
    }
  };

  const scrollTableBy = (offset: number) => {
    tableScrollRef.current?.scrollBy({ left: offset, behavior: "smooth" });
  };

  const buildDashboardParams = useCallback(() => {
    const params: Record<string, string> = { marketId: selectedMarket };
    if (effectiveOrigin !== "ALL") {
      params.origin = effectiveOrigin;
    }
    if (dashboardFilters) {
      if (dashboardFilters.startDate)
        params.startDate = dashboardFilters.startDate;
      if (dashboardFilters.endDate) params.endDate = dashboardFilters.endDate;
      if (dashboardFilters.driver && dashboardFilters.driver !== "ALL") {
        params.driverId = dashboardFilters.driver;
      }
      if (dashboardFilters.status && dashboardFilters.status !== "ALL") {
        params.status = dashboardFilters.status;
      }
      if (dashboardFilters.search.trim()) {
        params.search = dashboardFilters.search.trim();
      }
    }
    return params;
  }, [selectedMarket, effectiveOrigin, dashboardFilters]);

  const fetchDashboardNow = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await axios.get(`${API_URL}/admin/dashboard`, {
        params: buildDashboardParams(),
      });
      setData(response.data);
      setLastUpdatedAt(Date.now());
    } catch (error) {
      console.error("Erro ao carregar dashboard:", error);
    } finally {
      setRefreshing(false);
    }
  }, [API_URL, buildDashboardParams]);

  useEffect(() => {
    let active = true;
    let fetching = false;

    const loadDashboard = async () => {
      if (fetching) return;
      fetching = true;

      try {
        const response = await axios.get(`${API_URL}/admin/dashboard`, {
          params: buildDashboardParams(),
        });
        if (active) {
          setData(response.data);
          setLastUpdatedAt(Date.now());
        }
      } catch (error) {
        console.error("Erro ao carregar dashboard:", error);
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

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      clearInterval(interval);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [API_URL, buildDashboardParams]);

  const fetchMarkets = useCallback(async () => {
    try {
      const response = await axios.get(`${API_URL}/markets`);
      const list: Market[] = Array.isArray(response.data) ? response.data : [];
      setMarkets(list);
      setSelectedMarket((current) => {
        if (
          list.length > 0 &&
          current !== "ALL" &&
          !list.some((m) => m.id === current)
        ) {
          localStorage.setItem(MARKET_KEY, "ALL");
          return "ALL";
        }
        return current;
      });
    } catch (error) {
      console.error("Erro ao buscar mercados:", error);
    }
  }, [API_URL]);

  const fetchVehicles = useCallback(async () => {
    setLoadingVehiclesList(true);
    try {
      const response = await axios.get(`${API_URL}/vehicles`);
      setVehicles(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error("Erro ao buscar veículos:", error);
    } finally {
      setLoadingVehiclesList(false);
    }
  }, [API_URL]);

  useEffect(() => {
    let active = true;

    const loadInitialCatalogs = async () => {
      try {
        const response = await axios.get(`${API_URL}/markets`);
        if (active) {
          const list: Market[] = Array.isArray(response.data)
            ? response.data
            : [];
          setMarkets(list);
          setSelectedMarket((current) => {
            if (
              list.length > 0 &&
              current !== "ALL" &&
              !list.some((m) => m.id === current)
            ) {
              localStorage.setItem(MARKET_KEY, "ALL");
              return "ALL";
            }
            return current;
          });
        }
      } catch (error) {
        console.error("Erro ao buscar mercados:", error);
      }

      try {
        const response = await axios.get(`${API_URL}/vehicles`);
        if (active) {
          setVehicles(Array.isArray(response.data) ? response.data : []);
        }
      } catch (error) {
        console.error("Erro ao buscar veículos:", error);
      }
    };

    void loadInitialCatalogs();
    return () => {
      active = false;
    };
  }, [API_URL]);

  const handleSelectMarket = (value: string) => {
    setSelectedMarket(value);
    localStorage.setItem(MARKET_KEY, value);
    setSelectedDeliveryId(null);
    setPinnedDeliveryIds([]);
    setMapMode("ALL");
    setCurrentPage(1);
  };

  const handleSelectOrigin = (value: "ALL" | OrderOrigin) => {
    setSelectedOrigin(value);
    if (dashboardFilters) {
      setDashboardFilters((prev) => (prev ? { ...prev, origin: value } : null));
    }
    setFilters((prev) => ({ ...prev, origin: value }));
    setSelectedDeliveryId(null);
    setCurrentPage(1);
  };

  const showMarketTags = markets.length > 1 && selectedMarket === "ALL";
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
      address: m.address ?? "",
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
      alert("Este navegador não consegue obter a localização.");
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
        alert(
          "Não foi possível pegar a localização. Digite a latitude e a longitude.",
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const handleSaveMarket = async (e: FormEvent) => {
    e.preventDefault();
    setLoadingMarket(true);
    const num = (v: string) => Number(v.trim().replace(",", "."));
    const payload = {
      name: marketForm.name.trim(),
      address: marketForm.address.trim(),
      latitude: num(marketForm.latitude),
      longitude: num(marketForm.longitude),
      radiusMeters: num(marketForm.radiusMeters),
    };
    try {
      if (editingMarketId)
        await axios.put(`${API_URL}/markets/${editingMarketId}`, payload);
      else await axios.post(`${API_URL}/markets`, payload);
      cancelEditMarket();
      await fetchMarkets();
    } catch (error) {
      alert(getErrorMessage(error, "Erro ao salvar o mercado."));
    } finally {
      setLoadingMarket(false);
    }
  };

  const handleToggleMarket = async (m: Market) => {
    if (
      m.active &&
      !window.confirm(
        `Desativar "${m.name}"? Os caixas deste mercado não conseguirão mais entrar.`,
      )
    ) {
      return;
    }
    try {
      await axios.put(`${API_URL}/markets/${m.id}`, { active: !m.active });
      await fetchMarkets();
    } catch (error) {
      alert(getErrorMessage(error, "Erro ao atualizar o mercado."));
    }
  };

  const handleDeleteMarket = async (m: Market) => {
    if (
      !window.confirm(
        `Excluir o mercado "${m.name}"? Esta ação não pode ser desfeita.`,
      )
    )
      return;
    try {
      await axios.delete(`${API_URL}/markets/${m.id}`);
      await fetchMarkets();
    } catch (error) {
      alert(getErrorMessage(error, "Erro ao excluir o mercado."));
    }
  };

  const openVehicleModal = () => {
    setEditingVehicleId(null);
    setVehicleForm(emptyVehicleForm());
    setVehicleSearch("");
    setShowVehicleModal(true);
    void fetchVehicles();
  };

  const startEditVehicle = (v: AdminVehicle) => {
    setEditingVehicleId(v.id);
    setVehicleForm({ name: v.name, plate: v.plate });
  };

  const cancelEditVehicle = () => {
    setEditingVehicleId(null);
    setVehicleForm(emptyVehicleForm());
  };

  const handleSaveVehicle = async (e: FormEvent) => {
    e.preventDefault();
    const name = vehicleForm.name.trim();
    const plate = vehicleForm.plate.trim().toUpperCase().replace(/\s+/g, "");

    if (!name) {
      alert("Informe o modelo/nome do veículo.");
      return;
    }
    if (plate.length < 7) {
      alert("Informe uma placa válida.");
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
      alert(getErrorMessage(error, "Erro ao salvar o veículo."));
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
      alert(getErrorMessage(error, "Erro ao atualizar o veículo."));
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
      alert(getErrorMessage(error, "Erro ao excluir o veículo."));
    }
  };

  const fetchUsers = async () => {
    try {
      const response = await axios.get(`${API_URL}/users`);
      setUsersList(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error("Erro ao buscar usuários:", error);
    }
  };

  const openUserModal = () => {
    setEditingUserId(null);
    setNewUser(emptyUserForm());
    setUserFilters({ search: "", role: "ALL", marketId: selectedMarket });
    setShowUserModal(true);
    void fetchUsers();
  };

  const startEditUser = (u: AdminUser) => {
    setEditingUserId(u.id);
    setNewUser({
      name: u.name,
      email: u.email,
      password: "",
      role: roleToFormValue(u.role),
      marketId: u.marketId ?? u.market?.id ?? "",
    });
  };

  const cancelEditUser = () => {
    setEditingUserId(null);
    setNewUser(emptyUserForm());
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (newUser.role === "CAIXA" && !newUser.marketId) {
      alert("Escolha o mercado do caixa.");
      return;
    }
    setLoadingUser(true);
    try {
      if (editingUserId) {
        const payload: Record<string, unknown> = {
          name: newUser.name.trim(),
          email: newUser.email.trim(),
          role: newUser.role,
          marketId: newUser.role === "CAIXA" ? newUser.marketId : null,
        };
        if (newUser.password.trim() !== "") {
          payload.password = newUser.password;
        }
        await axios.put(`${API_URL}/users/${editingUserId}`, payload);
        cancelEditUser();
        await fetchUsers();
        alert("Usuário atualizado com sucesso!");
      } else {
        await axios.post(`${API_URL}/users`, {
          ...newUser,
          name: newUser.name.trim(),
          email: newUser.email.trim(),
          marketId: newUser.role === "CAIXA" ? newUser.marketId : undefined,
        });
        setNewUser(emptyUserForm());
        await fetchUsers();
        alert("Usuário cadastrado com sucesso!");
      }
    } catch (error) {
      alert(
        getErrorMessage(
          error,
          editingUserId
            ? "Erro ao atualizar usuário."
            : "Erro ao cadastrar usuário.",
        ),
      );
    } finally {
      setLoadingUser(false);
    }
  };

  const handleChangeRole = (role: string) => {
    const defaultMarket =
      selectedMarket !== "ALL" &&
      activeMarkets.some((m) => m.id === selectedMarket)
        ? selectedMarket
        : (activeMarkets[0]?.id ?? "");
    setNewUser((u) => ({
      ...u,
      role,
      marketId: role === "CAIXA" ? u.marketId || defaultMarket : "",
    }));
  };

  const handleDeleteUser = async (id: string) => {
    if (
      !window.confirm(
        "Tem certeza que deseja excluir este usuário? Esta ação não pode ser desfeita.",
      )
    ) {
      return;
    }
    try {
      await axios.delete(`${API_URL}/users/${id}`);
      if (editingUserId === id) cancelEditUser();
      await fetchUsers();
    } catch (error) {
      alert(getErrorMessage(error, "Erro ao excluir usuário."));
    }
  };

  const fetchCustomers = useCallback(async () => {
    setLoadingCustomers(true);
    try {
      const response = await axios.get(`${API_URL}/customers`, {
        params: { marketId: "ALL" },
      });
      setCustomersList(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.error("Erro ao buscar clientes:", error);
    } finally {
      setLoadingCustomers(false);
    }
  }, [API_URL]);

  const openCustomerModal = () => {
    setEditingCustomer(null);
    setCustomerEditForm(emptyCustomerEditForm());
    setCustomerFilters({ search: "", marketId: selectedMarket, type: "ALL" });
    setShowCustomerModal(true);
    void fetchCustomers();
  };

  const startEditCustomer = (c: AdminCustomer) => {
    setEditingCustomer(c);
    setCustomerEditForm({
      name: c.name ?? "",
      phone: c.phone ?? "",
      neighborhood: c.neighborhood ?? "",
      street: c.street ?? "",
      number: c.number ?? "",
      reference: c.reference ?? "",
      isRural: Boolean(c.isRural),
      marketId: c.marketId ?? c.market?.id ?? "",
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
      alert("Informe o nome do cliente.");
      return;
    }
    if (!neighborhood) {
      alert("Informe o bairro do cliente.");
      return;
    }
    if (!customerEditForm.isRural && (!street || !number)) {
      alert("Informe a rua e o número (ou marque como sítio / zona rural).");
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
      alert("Cliente atualizado com sucesso!");
    } catch (error) {
      alert(getErrorMessage(error, "Erro ao atualizar cliente."));
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleDeleteCustomer = async (c: AdminCustomer) => {
    if (
      !window.confirm(
        `Excluir o cliente "${c.name}"? Esta ação não pode ser desfeita.`,
      )
    )
      return;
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
          "Não foi possível excluir este cliente. Verifique se ele possui entregas vinculadas.",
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
            status: "ALL",
            marketId: selectedMarket,
          },
        });
        setHistoryData(response.data);
      } catch (error) {
        console.error("Erro ao buscar histórico:", error);
        alert("Erro ao buscar histórico.");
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
    if (
      nextFilters.driver &&
      nextFilters.driver !== "ALL" &&
      nextFilters.driver !== "NONE"
    ) {
      setTripDriver(nextFilters.driver);
    } else {
      setTripDriver("ALL");
    }
    setSelectedDeliveryId(null);
    setPinnedDeliveryIds([]);
    setMapMode("ALL");
    setCurrentPage(1);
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
    setSelectedOrigin("ALL");
    setFilters((prev) => ({ ...prev, origin: "ALL" }));
    setTripDriver("ALL");
    setSelectedDeliveryId(null);
    setPinnedDeliveryIds([]);
    setMapMode("ALL");
    setCurrentPage(1);
  };

  useEffect(() => {
    const restored = restoredState.current;
    if (!restored?.openHistory && restored?.dashboardFilters === undefined)
      return;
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
            status: "ALL",
            marketId: selectedMarket,
          },
        });
        if (active) setHistoryData(response.data);
      } catch (error) {
        console.error("Erro ao buscar histórico:", error);
        if (active) alert("Erro ao buscar histórico.");
      } finally {
        if (active) setLoadingHistory(false);
      }
    };

    void loadRestoredHistory();
    return () => {
      active = false;
    };
  }, [API_URL, selectedMarket, navigate, location.pathname]);

  const updateFilter = <K extends keyof HistoryFilters>(
    key: K,
    value: HistoryFilters[K],
  ) => {
    setHistoryTouched(true);
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const goToDetails = (deliveryId: string, fromHistory = false) =>
    navigate(
      `/admin/entrega/${deliveryId}`,
      fromHistory
        ? { state: { from: "history", filters, dashboardFilters } }
        : dashboardFilters
          ? { state: { from: "dashboard", dashboardFilters } }
          : undefined,
    );

  const handleFocusOnMap = (deliveryId: string) => {
    setFocusedDriverId(null);
    if (selectedDeliveryId === deliveryId && pinnedDeliveryIds.length <= 1) {
      setSelectedDeliveryId(null);
      setPinnedDeliveryIds([]);
      setMapMode("ALL");
      return;
    }
    setSelectedDeliveryId(deliveryId);
    setPinnedDeliveryIds([deliveryId]);
    setMapMode("SELECTED");
    mapSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  };

  const handleTogglePinSelection = (deliveryId: string) => {
    setFocusedDriverId(null);
    setPinnedDeliveryIds((prev) => {
      const exists = prev.includes(deliveryId);
      const next = exists
        ? prev.filter((id) => id !== deliveryId)
        : [...prev, deliveryId];
      if (next.length === 0) {
        setSelectedDeliveryId(null);
        setMapMode("ALL");
      } else if (next.length === 1) {
        setSelectedDeliveryId(next[0]);
        setMapMode("SELECTED");
      } else {
        setSelectedDeliveryId(null);
        setMapMode("SELECTED");
      }
      return next;
    });
  };

  const handleResetMap = () => {
    setSelectedDeliveryId(null);
    setPinnedDeliveryIds([]);
    setFocusedDriverId(null);
    setMapMode("ALL");
  };

  const handleClickDriverCard = (driverId: string) => {
    if (focusedDriverId === driverId) {
      setFocusedDriverId(null);
      setSelectedDeliveryId(null);
      setMapMode("ALL");
      return;
    }
    setFocusedDriverId(driverId);
    setPinnedDeliveryIds([]);
    const driver = data?.drivers.find((d) => d.id === driverId);
    if (driver?.currentDelivery) {
      setSelectedDeliveryId(driver.currentDelivery.id);
    } else {
      setSelectedDeliveryId(null);
    }
    setMapMode("ALL");
  };

  const viagensAgrupadas = useMemo<Record<string, TripView[]>>(() => {
    if (!data) return {};
    const allTrips = data.trips ?? [];
    const ms = (iso?: string | null) => (iso ? new Date(iso).getTime() : null);
    const sortKey = (d: DashboardDelivery) =>
      ms(d.startedAt) ?? ms(d.createdAt) ?? 0;

    const byDriver: Record<
      string,
      { name: string; deliveries: DashboardDelivery[] }
    > = {};
    data.history.forEach((d) => {
      if (!d.driver) return;
      if (d.status === "CANCELED" && dashboardFilters?.status !== "CANCELED")
        return;
      if (tripDriver !== "ALL" && d.driver.id !== tripDriver) return;
      if (!byDriver[d.driver.id])
        byDriver[d.driver.id] = { name: d.driver.name, deliveries: [] };
      byDriver[d.driver.id].deliveries.push(d);
    });

    const result: Record<string, TripView[]> = {};

    Object.entries(byDriver).forEach(([driverId, { name, deliveries }]) => {
      const views: Omit<TripView, "numero">[] = [];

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
            tempoForaMercado: Math.max(
              0,
              Math.round(((back ?? now) - left) / 60000),
            ),
            entregas,
          });
        });

      const orphans = deliveries.filter((d) => !d.tripId);

      const legacy = orphans
        .filter((d) => d.startedAt)
        .sort((a, b) => sortKey(a) - sortKey(b));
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
          tempoForaMercado: Math.max(
            0,
            Math.round(((unfinished ? now : lastEnd) - first) / 60000),
          ),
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
        (a, b) =>
          new Date(a.dataReferencia).getTime() -
          new Date(b.dataReferencia).getTime(),
      );
      const numbered: TripView[] = views.map((v, index) => ({
        ...v,
        numero: index + 1,
      }));

      const waiting = orphans
        .filter((d) => !d.startedAt)
        .sort((a, b) => sortKey(a) - sortKey(b));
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
  }, [data, dashboardFilters?.status, tripDriver, now]);

  const allDeliveries = useMemo(() => data?.history ?? [], [data?.history]);

  const unassigned = useMemo(
    () =>
      allDeliveries
        .filter((d) => {
          if (d.driver) return false;
          if (!dashboardFilters) {
            return d.status !== "DELIVERED" && d.status !== "CANCELED";
          }
          return true;
        })
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        ),
    [allDeliveries, dashboardFilters],
  );

  const tableBaseDeliveries = useMemo(() => {
    const term = tableSearch.trim().toLowerCase();
    return allDeliveries.filter((d) => {
      if (tableDriverFilter === "NONE" && d.driver !== null) return false;
      if (
        tableDriverFilter !== "ALL" &&
        tableDriverFilter !== "NONE" &&
        d.driver?.id !== tableDriverFilter
      ) {
        return false;
      }
      if (
        tableVehicleFilter !== "ALL" &&
        d.vehicle?.id !== tableVehicleFilter
      ) {
        return false;
      }
      if (!term) return true;
      const summary = getProcessSummary(d.attempts);
      return (
        d.id.toLowerCase().includes(term) ||
        d.customer.name.toLowerCase().includes(term) ||
        (d.customer.neighborhood?.toLowerCase().includes(term) ?? false) ||
        (d.customer.street?.toLowerCase().includes(term) ?? false) ||
        (d.driver?.name.toLowerCase().includes(term) ?? false) ||
        (summary.lastPostponeDriver?.name.toLowerCase().includes(term) ??
          false) ||
        (d.vehicle?.name.toLowerCase().includes(term) ?? false) ||
        (d.vehicle?.plate.toLowerCase().includes(term) ?? false) ||
        (d.market?.name.toLowerCase().includes(term) ?? false)
      );
    });
  }, [allDeliveries, tableDriverFilter, tableVehicleFilter, tableSearch]);

  const statusCounts = useMemo(() => {
    const nonCanceled = tableBaseDeliveries.filter(
      (d) => d.status !== "CANCELED",
    );
    return {
      ALL: nonCanceled.length,
      UNASSIGNED: nonCanceled.filter(
        (d) => !d.driver && d.status !== "DELIVERED",
      ).length,
      POSTPONED: nonCanceled.filter((d) => d.status === "POSTPONED").length,
      WAITING_START: nonCanceled.filter(
        (d) =>
          (d.status === "IN_TRANSIT" && !d.startedAt) ||
          d.status === "PENDING" ||
          d.status === "POSTPONED",
      ).length,
      IN_ROUTE: nonCanceled.filter(
        (d) => d.status === "IN_TRANSIT" && Boolean(d.startedAt),
      ).length,
      DELIVERED: nonCanceled.filter((d) => d.status === "DELIVERED").length,
      CANCELED: tableBaseDeliveries.filter((d) => d.status === "CANCELED")
        .length,
    };
  }, [tableBaseDeliveries]);

  const filteredTableDeliveries = useMemo(() => {
    return tableBaseDeliveries.filter((d) => {
      if (quickStatus === "ALL") return d.status !== "CANCELED";
      if (quickStatus === "UNASSIGNED") {
        return !d.driver && d.status !== "DELIVERED" && d.status !== "CANCELED";
      }
      if (quickStatus === "POSTPONED") return d.status === "POSTPONED";
      if (quickStatus === "WAITING_START") {
        return (
          (d.status === "IN_TRANSIT" && !d.startedAt) ||
          d.status === "PENDING" ||
          d.status === "POSTPONED"
        );
      }
      if (quickStatus === "IN_ROUTE")
        return d.status === "IN_TRANSIT" && Boolean(d.startedAt);
      if (quickStatus === "DELIVERED") return d.status === "DELIVERED";
      if (quickStatus === "CANCELED") return d.status === "CANCELED";
      return true;
    });
  }, [tableBaseDeliveries, quickStatus]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredTableDeliveries.length / ITEMS_PER_PAGE),
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginatedDeliveries = filteredTableDeliveries.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE,
  );

  const mapDeliveries = useMemo(() => {
    let base = allDeliveries;
    if (focusedDriverId) {
      base = base.filter((d) => d.driver?.id === focusedDriverId);
    }
    if (mapMode === "SELECTED" && pinnedDeliveryIds.length > 0) {
      const set = new Set(pinnedDeliveryIds);
      return allDeliveries.filter((d) => set.has(d.id));
    }
    if (mapMode === "IN_ROUTE") {
      return base.filter(
        (d) => d.status === "IN_TRANSIT" && Boolean(d.startedAt),
      );
    }
    if (mapMode === "WAITING") {
      return base.filter(
        (d) =>
          d.status === "PENDING" ||
          d.status === "POSTPONED" ||
          (d.status === "IN_TRANSIT" && !d.startedAt),
      );
    }
    if (mapMode === "DELIVERED") {
      return base.filter((d) => d.status === "DELIVERED");
    }
    return base;
  }, [allDeliveries, focusedDriverId, mapMode, pinnedDeliveryIds]);

  const mapDrivers = useMemo(() => {
    const list = data?.drivers ?? [];
    if (focusedDriverId) {
      return list.filter((d) => d.id === focusedDriverId);
    }
    if (mapMode === "SELECTED" && pinnedDeliveryIds.length > 0) {
      const driverIds = new Set(
        mapDeliveries
          .map((d) => d.driver?.id)
          .filter((id): id is string => Boolean(id)),
      );
      if (driverIds.size > 0) {
        return list.filter((d) => driverIds.has(d.id));
      }
    }
    return list;
  }, [
    data?.drivers,
    focusedDriverId,
    mapMode,
    pinnedDeliveryIds,
    mapDeliveries,
  ]);

  const handleExportCsv = () => {
    const headers = [
      "Pedido",
      "Cliente",
      "Bairro",
      "Endereço",
      "Origem",
      "Motorista",
      "Veículo",
      "Status",
      "Registro",
      "Valor",
      "Pagamento",
    ];
    const escapeCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = filteredTableDeliveries.map((d) => {
      const status = getDeliveryStatusMeta(d).label;
      const address = [d.customer.street, d.customer.number]
        .filter(Boolean)
        .join(", ");
      const paymentLabel =
        `${d.isPaid ? "Pago" : "Cobrar"} ${paymentMethodShort(d.paymentMethod)}`.trim();
      return [
        `#${d.id.substring(0, 5)}`,
        d.customer.name,
        d.customer.neighborhood || "",
        address,
        getOrderOrigin(d.origin) === "DELIVERY" ? "Delivery" : "Loja",
        d.driver?.name || "Não atribuído",
        d.vehicle ? `${d.vehicle.name} (${d.vehicle.plate})` : "",
        status,
        `${formatShortDate(d.createdAt)} ${formatTime(d.createdAt)}`,
        d.amount !== null && d.amount !== undefined ? formatBRL(d.amount) : "",
        paymentLabel,
      ]
        .map(escapeCell)
        .join(";");
    });

    const csvContent = `\uFEFF${headers.map(escapeCell).join(";")}\n${rows.join("\n")}`;
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `entregas-${formatShortDate(new Date().toISOString()).replace("/", "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading || !data) {
    return (
      <div className="flex-1 flex items-center justify-center h-full min-h-[60vh]">
        <Loader2 className="animate-spin text-[#1A4B9F]" size={40} />
      </div>
    );
  }

  const todasViagens = Object.values(viagensAgrupadas).flat();
  const viagensComTempo = todasViagens.filter(
    (v) => !v.aguardandoSaida && !v.aindaFora && v.tempoForaMercado > 0,
  );
  const mediaTempoFora =
    viagensComTempo.length > 0
      ? Math.round(
          viagensComTempo.reduce((acc, v) => acc + v.tempoForaMercado, 0) /
            viagensComTempo.length,
        )
      : 0;

  const activeDashboardDeliveries = allDeliveries.filter(
    (d) => d.status !== "CANCELED",
  );
  const metricStoreCount =
    data.metrics.storeCount ??
    activeDashboardDeliveries.filter(
      (d) => getOrderOrigin(d.origin) === "STORE",
    ).length;
  const metricDeliveryCount =
    data.metrics.deliveryCount ??
    activeDashboardDeliveries.filter(
      (d) => getOrderOrigin(d.origin) === "DELIVERY",
    ).length;
  const completionPct =
    data.metrics.totalToday > 0
      ? Math.round((data.metrics.completed / data.metrics.totalToday) * 100)
      : 0;

  const oldestUnassigned = unassigned[0] ?? null;
  const postponedUnassignedCount = unassigned.filter(
    (d) => d.status === "POSTPONED",
  ).length;

  const onlineDriversCount = data.drivers.filter(
    (d) => d.connectionStatus === "ONLINE",
  ).length;

  const activeDriverFilterName =
    dashboardFilters && dashboardFilters.driver !== "ALL"
      ? dashboardFilters.driver === "NONE"
        ? "Sem motorista"
        : (data.drivers.find((d) => d.id === dashboardFilters.driver)?.name ??
          "Motorista selecionado")
      : null;

  const isMapFiltered =
    mapMode !== "ALL" ||
    Boolean(selectedDeliveryId) ||
    Boolean(focusedDriverId) ||
    pinnedDeliveryIds.length > 0;

  const uniqueVehiclesInDeliveries = Array.from(
    new Map(
      allDeliveries
        .filter((d): d is DashboardDelivery & { vehicle: DeliveryVehicle } =>
          Boolean(d.vehicle),
        )
        .map((d) => [d.vehicle.id, d.vehicle]),
    ).values(),
  );

  const totalTripsCount = todasViagens.length;

  return (
    <div className="flex flex-col xl:flex-row gap-5 pb-10 min-h-full">
      <aside className="xl:w-60 shrink-0">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3 xl:sticky xl:top-4 flex flex-col gap-4">
          <div className="flex xl:flex-col gap-1.5 overflow-x-auto pb-1 xl:pb-0">
            <span className="hidden xl:block px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Operação
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTableTab("DELIVERIES");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-blue-50 text-[#1A4B9F] whitespace-nowrap transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <LayoutGrid size={16} /> Visão geral
              </span>
              <span className="text-[11px] font-bold bg-white/80 text-[#1A4B9F] px-2 py-0.5 rounded-full">
                {data.metrics.totalToday}
              </span>
            </button>
            <button
              type="button"
              onClick={openHistoryModal}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Calendar size={16} className="text-slate-400" /> Histórico
                filtrado
              </span>
            </button>
          </div>

          <div className="border-t border-slate-100 pt-3 flex xl:flex-col gap-1.5 overflow-x-auto pb-1 xl:pb-0">
            <span className="hidden xl:block px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Cadastros
            </span>
            <button
              type="button"
              onClick={openMarketModal}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Store size={16} className="text-indigo-500" /> Mercados
              </span>
              <span className="text-[11px] font-semibold text-slate-400">
                {markets.length}
              </span>
            </button>
            <button
              type="button"
              onClick={openVehicleModal}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Car size={16} className="text-slate-500" /> Veículos
              </span>
              <span className="text-[11px] font-semibold text-slate-400">
                {vehicles.length}
              </span>
            </button>
            <button
              type="button"
              onClick={openCustomerModal}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <User size={16} className="text-amber-500" /> Clientes
              </span>
            </button>
            <button
              type="button"
              onClick={openUserModal}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Users size={16} className="text-[#1A4B9F]" /> Equipe
              </span>
              <span className="text-[11px] font-semibold text-slate-400">
                {data.drivers.length} mot.
              </span>
            </button>
          </div>

          <div className="hidden xl:flex items-center justify-between border-t border-slate-100 pt-3 px-3 text-[11px]">
            <span className="flex items-center gap-2 font-semibold text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Operação online
            </span>
            <span className="text-slate-400 font-medium">
              {onlineDriversCount} GPS
            </span>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Visão geral
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {dashboardFilters
                ? `Período filtrado: ${formatInputDateLabel(dashboardFilters.startDate)} até ${formatInputDateLabel(dashboardFilters.endDate)}`
                : formatLongToday(now)}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-xs">
              <Store size={14} className="text-slate-500 shrink-0" />
              <select
                value={selectedMarket}
                onChange={(e) => handleSelectMarket(e.target.value)}
                className="text-xs font-semibold text-slate-700 bg-transparent outline-none max-w-[180px]"
                title="Filtrar por mercado"
              >
                <option value="ALL">Todos os mercados</option>
                {markets.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.active ? "" : " (desativado)"}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={openHistoryModal}
              className="flex items-center gap-2 bg-white border border-slate-200 hover:border-[#1A4B9F] rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors"
            >
              <Calendar size={14} className="text-slate-500" />
              {dashboardFilters
                ? `${formatInputDateLabel(dashboardFilters.startDate)} – ${formatInputDateLabel(dashboardFilters.endDate)}`
                : formatCompactToday(now)}
            </button>
          </div>
        </div>

        {dashboardFilters && (
          <div className="bg-blue-50/80 border border-blue-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap text-xs text-blue-950">
              <Calendar size={15} className="text-[#1A4B9F] shrink-0" />
              <span className="font-bold">Filtro de período ativo:</span>
              <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
                {formatInputDateLabel(dashboardFilters.startDate)} até{" "}
                {formatInputDateLabel(dashboardFilters.endDate)}
              </span>
              {dashboardFilters.origin !== "ALL" && (
                <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
                  Origem: {originLabelMap[dashboardFilters.origin]}
                </span>
              )}
              {activeDriverFilterName && (
                <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
                  Motorista: {activeDriverFilterName}
                </span>
              )}
              {dashboardFilters.status !== "ALL" && (
                <span className="bg-white border border-blue-200 px-2.5 py-0.5 rounded-full font-semibold">
                  Situação:{" "}
                  {statusLabelMap[dashboardFilters.status] ??
                    dashboardFilters.status}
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
                Alterar
              </button>
              <button
                type="button"
                onClick={clearDashboardFilters}
                className="text-xs font-bold text-white bg-[#1A4B9F] hover:bg-blue-800 px-3 py-1.5 rounded-lg transition-colors"
              >
                Voltar ao tempo real
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                {dashboardFilters ? "Entregas no período" : "Entregas do dia"}
              </span>
              <span className="w-7 h-7 rounded-lg bg-blue-50 text-[#1A4B9F] flex items-center justify-center">
                <Package size={15} />
              </span>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-bold text-slate-900">
                {data.metrics.totalToday}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {metricStoreCount} loja · {metricDeliveryCount} delivery
              </p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Finalizadas
              </span>
              <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 size={15} />
              </span>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-bold text-slate-900">
                {data.metrics.completed}
              </p>
              <p className="text-[11px] text-emerald-600 font-medium mt-1">
                {completionPct}% das entregas
              </p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Pendentes / em rota
              </span>
              <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <Clock size={15} />
              </span>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-bold text-slate-900">
                {data.metrics.pending}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {unassigned.length} sem motorista
              </p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Tempo médio fora
              </span>
              <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Hourglass size={15} />
              </span>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-bold text-slate-900">
                {mediaTempoFora}{" "}
                <span className="text-xs font-normal text-slate-400">min</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Saída até retorno
              </p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                Tempo médio de rota
              </span>
              <span className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                <Route size={15} />
              </span>
            </div>
            <div className="mt-3">
              <p className="text-2xl font-bold text-slate-900">
                {data.metrics.avgRouteTime}{" "}
                <span className="text-xs font-normal text-slate-400">min</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Início até conclusão
              </p>
            </div>
          </div>
        </div>

        <div
          ref={mapSectionRef}
          className="grid grid-cols-1 lg:grid-cols-12 gap-4"
        >
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-800">
                  Operação em tempo real
                </h3>
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                  {(
                    [
                      { key: "ALL", label: "Todas" },
                      { key: "IN_ROUTE", label: "Em rota" },
                      { key: "WAITING", label: "Aguardando" },
                      { key: "DELIVERED", label: "Finalizadas" },
                    ] as Array<{ key: MapMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setSelectedDeliveryId(null);
                        setPinnedDeliveryIds([]);
                        setMapMode(opt.key);
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        mapMode === opt.key && !focusedDriverId
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-700"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  {pinnedDeliveryIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMapMode("SELECTED")}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        mapMode === "SELECTED"
                          ? "bg-[#1A4B9F] text-white shadow-xs"
                          : "text-[#1A4B9F] hover:bg-blue-50"
                      }`}
                    >
                      Específicas ({pinnedDeliveryIds.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {isMapFiltered && (
                  <button
                    type="button"
                    onClick={handleResetMap}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1A4B9F] bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-full transition-colors"
                  >
                    <MapPin size={12} /> Mostrar todas
                  </button>
                )}
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  GPS ao vivo
                </span>
              </div>
            </div>

            <div className="relative flex-1 min-h-[390px] z-0">
              {focusedDriverId && (
                <div className="absolute top-3 left-3 z-[400] bg-white/95 backdrop-blur-xs border border-slate-200 shadow-md rounded-xl px-3 py-2 flex items-center gap-2.5 text-xs">
                  <Truck size={14} className="text-[#1A4B9F]" />
                  <span className="font-semibold text-slate-800">
                    Focado em:{" "}
                    {data.drivers.find((d) => d.id === focusedDriverId)?.name ??
                      "Motorista"}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetMap}
                    className="text-slate-400 hover:text-slate-700"
                    title="Limpar foco"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <DeliveryMap
                drivers={mapDrivers}
                deliveries={mapDeliveries}
                selectedDeliveryId={selectedDeliveryId}
              />
            </div>
          </div>

          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col min-h-[390px]">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-800">Motoristas</h3>
                <span className="text-[11px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                  {data.drivers.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchDashboardNow()}
                disabled={refreshing}
                className="p-1.5 rounded-lg text-slate-400 hover:text-[#1A4B9F] hover:bg-slate-50 transition-colors disabled:opacity-50"
                title="Atualizar agora"
              >
                <RefreshCw
                  size={14}
                  className={refreshing ? "animate-spin" : ""}
                />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[350px]">
              {data.drivers.length === 0 && (
                <p className="p-5 text-xs text-slate-400 text-center">
                  Nenhum motorista cadastrado.
                </p>
              )}

              {data.drivers.map((driver) => {
                const isSelected = focusedDriverId === driver.id;
                const activeCount = allDeliveries.filter(
                  (d) =>
                    d.driver?.id === driver.id &&
                    d.status === "IN_TRANSIT" &&
                    Boolean(d.startedAt),
                ).length;

                return (
                  <button
                    key={driver.id}
                    type="button"
                    onClick={() => handleClickDriverCard(driver.id)}
                    className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? "bg-blue-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-xs font-bold text-white ${getAvatarColor(driver.name)}`}
                      >
                        {getInitials(driver.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 capitalize truncate">
                          {driver.name}
                        </p>

                        {driver.connectionStatus === "DESCONECTADO" ? (
                          <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                            <WifiOff size={11} /> Desconectado
                          </p>
                        ) : driver.status === "EM_ROTA" &&
                          driver.currentDelivery?.startedAt ? (
                          <>
                            <p className="text-xs text-slate-600 mt-0.5 truncate">
                              {activeCount > 1
                                ? `${activeCount} entregas em rota`
                                : `Em rota · ${driver.currentDelivery.customer.neighborhood}`}
                              {(driver.queuedCount ?? 0) > 0 &&
                                ` · +${driver.queuedCount} fila`}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                              <span className="text-[10px] font-semibold text-[#1A4B9F] bg-blue-50 px-1.5 py-0.5 rounded">
                                Fora há{" "}
                                {formatDuration(
                                  calcMinutesNumber(
                                    driver.openTripLeftAt ??
                                      driver.currentDelivery.startedAt,
                                    now,
                                  ),
                                )}
                              </span>
                              {driver.currentDelivery.vehicle && (
                                <VehicleTag
                                  vehicle={driver.currentDelivery.vehicle}
                                />
                              )}
                            </div>
                          </>
                        ) : driver.status === "VOLTANDO" ? (
                          <p className="text-xs text-[#1A4B9F] font-medium mt-0.5">
                            Voltando · fora há{" "}
                            {formatDuration(
                              calcMinutesNumber(driver.openTripLeftAt, now),
                            )}
                            {(driver.queuedCount ?? 0) > 0 &&
                              ` · ${driver.queuedCount} fila`}
                          </p>
                        ) : driver.status === "NO_MERCADO" ? (
                          <>
                            {(driver.queuedCount ?? 0) > 0 && (
                              <p className="text-xs text-slate-500 mt-0.5">
                                {driver.queuedCount} aguardando saída
                              </p>
                            )}
                            <p className="text-xs text-emerald-600 font-medium flex items-center gap-1.5 mt-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Disponível no mercado
                              {markets.length > 1 && driver.currentMarket?.name
                                ? ` · ${driver.currentMarket.name}`
                                : ""}
                            </p>
                          </>
                        ) : (
                          <p className="text-xs text-slate-400 mt-0.5">
                            Aguardando localização
                          </p>
                        )}

                        {driver.connectionStatus === "SINAL_PERDIDO" && (
                          <p className="text-[11px] font-semibold text-amber-700 flex items-center gap-1 mt-1">
                            <AlertTriangle size={11} /> Sinal perdido
                          </p>
                        )}
                      </div>
                    </div>

                    <ChevronRight
                      size={16}
                      className={
                        isSelected
                          ? "text-[#1A4B9F] shrink-0"
                          : "text-slate-300 shrink-0"
                      }
                    />
                  </button>
                );
              })}
            </div>

            <div className="px-4 py-2.5 border-t border-slate-100 text-[11px] text-slate-400 flex items-center justify-between">
              <span>
                Última atualização às{" "}
                {formatTime(new Date(lastUpdatedAt).toISOString())}
              </span>
              {focusedDriverId && (
                <button
                  type="button"
                  onClick={handleResetMap}
                  className="text-[#1A4B9F] font-semibold hover:underline"
                >
                  Ver todos
                </button>
              )}
            </div>
          </div>
        </div>

        {unassigned.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-950 flex-wrap">
              <AlertTriangle size={16} className="text-amber-600 shrink-0" />
              <span className="font-bold">
                {unassigned.length}{" "}
                {unassigned.length === 1
                  ? "entrega aguardando motorista"
                  : "entregas aguardando motorista"}
              </span>
              {oldestUnassigned && (
                <span className="text-amber-800">
                  · O pedido mais antigo aguarda há{" "}
                  {formatDuration(
                    calcMinutesNumber(oldestUnassigned.createdAt, now),
                  )}
                </span>
              )}
              {postponedUnassignedCount > 0 && (
                <span className="text-[11px] font-bold bg-orange-100 text-orange-800 border border-orange-200 px-2 py-0.5 rounded-full">
                  {postponedUnassignedCount} adiada
                  {postponedUnassignedCount > 1 ? "s" : ""}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTableTab("DELIVERIES");
                setQuickStatus("UNASSIGNED");
                setCurrentPage(1);
                tableSectionRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                });
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:text-amber-950 transition-colors"
            >
              Ver entregas <ArrowRight size={14} />
            </button>
          </div>
        )}

        <div
          ref={tableSectionRef}
          className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col"
        >
          <div className="px-4 sm:px-5 pt-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setActiveTableTab("DELIVERIES")}
                className={`pb-3 text-sm font-bold border-b-2 transition-colors flex items-center gap-2 ${
                  activeTableTab === "DELIVERIES"
                    ? "border-[#1A4B9F] text-[#1A4B9F]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Entregas
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {statusCounts.ALL}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTableTab("TRIPS")}
                className={`pb-3 text-sm font-bold border-b-2 transition-colors flex items-center gap-2 ${
                  activeTableTab === "TRIPS"
                    ? "border-[#1A4B9F] text-[#1A4B9F]"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                Viagens
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {totalTripsCount}
                </span>
              </button>
            </div>

            {activeTableTab === "DELIVERIES" ? (
              <div className="flex items-center gap-2 pb-3 flex-wrap">
                <div className="relative flex-1 sm:w-64">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={tableSearch}
                    onChange={(e) => {
                      setTableSearch(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Buscar entrega, cliente ou placa..."
                    className="w-full border border-slate-200 rounded-xl py-2 pl-8 pr-3 text-xs text-slate-700 outline-none focus:border-[#1A4B9F] bg-slate-50/50 focus:bg-white transition-colors"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowTableFilters((prev) => !prev)}
                  className={`p-2 rounded-xl border transition-colors ${
                    showTableFilters ||
                    effectiveOrigin !== "ALL" ||
                    tableDriverFilter !== "ALL" ||
                    tableVehicleFilter !== "ALL"
                      ? "bg-blue-50 border-blue-200 text-[#1A4B9F]"
                      : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                  }`}
                  title="Mais filtros"
                >
                  <SlidersHorizontal size={15} />
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 transition-colors"
                  title="Exportar CSV"
                >
                  <Download size={15} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 pb-3">
                <select
                  value={tripDriver}
                  onChange={(e) => setTripDriver(e.target.value)}
                  className="border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-[#1A4B9F]"
                >
                  <option value="ALL">Todos os motoristas</option>
                  {data.drivers.map((driver) => (
                    <option key={driver.id} value={driver.id}>
                      {driver.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {activeTableTab === "DELIVERIES" ? (
            <>
              <div className="px-4 sm:px-5 py-3 border-b border-slate-100 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-1.5 overflow-x-auto flex-nowrap sm:flex-wrap pb-1 sm:pb-0 max-w-full">
                    {(
                      [
                        { key: "ALL", label: "Todas", count: statusCounts.ALL },
                        {
                          key: "UNASSIGNED",
                          label: "Sem motorista",
                          count: statusCounts.UNASSIGNED,
                        },
                        ...(statusCounts.POSTPONED > 0
                          ? [
                              {
                                key: "POSTPONED" as const,
                                label: "Adiadas",
                                count: statusCounts.POSTPONED,
                              },
                            ]
                          : []),
                        {
                          key: "WAITING_START",
                          label: "Aguardando saída",
                          count: statusCounts.WAITING_START,
                        },
                        {
                          key: "IN_ROUTE",
                          label: "Em rota",
                          count: statusCounts.IN_ROUTE,
                        },
                        {
                          key: "DELIVERED",
                          label: "Finalizadas",
                          count: statusCounts.DELIVERED,
                        },
                        ...(statusCounts.CANCELED > 0
                          ? [
                              {
                                key: "CANCELED" as const,
                                label: "Canceladas",
                                count: statusCounts.CANCELED,
                              },
                            ]
                          : []),
                      ] as Array<{
                        key: QuickStatusFilter;
                        label: string;
                        count: number;
                      }>
                    ).map((pill) => (
                      <button
                        key={pill.key}
                        type="button"
                        onClick={() => {
                          setQuickStatus(pill.key);
                          setCurrentPage(1);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                          quickStatus === pill.key
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        <span>{pill.label}</span>
                        <span
                          className={`text-[11px] ${
                            quickStatus === pill.key
                              ? "text-slate-300"
                              : "text-slate-400"
                          }`}
                        >
                          {pill.count}
                        </span>
                      </button>
                    ))}
                  </div>

                  {pinnedDeliveryIds.length > 0 && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#1A4B9F] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full">
                        {pinnedDeliveryIds.length} no mapa
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMapMode("SELECTED");
                          mapSectionRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "center",
                          });
                        }}
                        className="font-semibold text-slate-600 hover:text-[#1A4B9F]"
                      >
                        Ver no mapa
                      </button>
                      <button
                        type="button"
                        onClick={handleResetMap}
                        className="font-semibold text-slate-400 hover:text-slate-700"
                      >
                        Limpar
                      </button>
                    </div>
                  )}
                </div>

                {showTableFilters && (
                  <div className="flex items-center gap-2.5 flex-wrap pt-1">
                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
                      <Store size={13} className="text-slate-400" />
                      <select
                        value={effectiveOrigin}
                        onChange={(e) =>
                          handleSelectOrigin(
                            e.target.value as "ALL" | OrderOrigin,
                          )
                        }
                        className="text-xs font-semibold text-slate-700 bg-transparent outline-none"
                      >
                        <option value="ALL">Loja e delivery</option>
                        <option value="STORE">Somente Loja</option>
                        <option value="DELIVERY">Somente Delivery</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
                      <Truck size={13} className="text-slate-400" />
                      <select
                        value={tableDriverFilter}
                        onChange={(e) => {
                          setTableDriverFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="text-xs font-semibold text-slate-700 bg-transparent outline-none"
                      >
                        <option value="ALL">Todos os motoristas</option>
                        <option value="NONE">Não atribuído</option>
                        {data.drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
                      <Car size={13} className="text-slate-400" />
                      <select
                        value={tableVehicleFilter}
                        onChange={(e) => {
                          setTableVehicleFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="text-xs font-semibold text-slate-700 bg-transparent outline-none"
                      >
                        <option value="ALL">Todos os veículos</option>
                        {uniqueVehiclesInDeliveries.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} · {v.plate}
                          </option>
                        ))}
                      </select>
                    </div>

                    {(effectiveOrigin !== "ALL" ||
                      tableDriverFilter !== "ALL" ||
                      tableVehicleFilter !== "ALL" ||
                      tableSearch.trim() !== "") && (
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectOrigin("ALL");
                          setTableDriverFilter("ALL");
                          setTableVehicleFilter("ALL");
                          setTableSearch("");
                          setCurrentPage(1);
                        }}
                        className="text-xs font-semibold text-[#1A4B9F] hover:underline px-2"
                      >
                        Limpar filtros
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2 lg:hidden">
                <span className="text-[11px] font-medium text-slate-500">
                  Arraste a tabela para os lados para ver mais colunas
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollTableBy(-240)}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 active:bg-slate-100"
                    title="Rolar tabela para a esquerda"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollTableBy(240)}
                    className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 active:bg-slate-100"
                    title="Rolar tabela para a direita"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              <div
                ref={tableScrollRef}
                onMouseDown={handleTableMouseDown}
                onMouseMove={handleTableMouseMove}
                onMouseUp={handleTableMouseEnd}
                onMouseLeave={handleTableMouseEnd}
                style={{ WebkitOverflowScrolling: "touch" }}
                className={`overflow-x-auto overscroll-x-contain w-full ${
                  isDraggingTable
                    ? "cursor-grabbing select-none"
                    : "cursor-grab"
                }`}
              >
                <table className="w-full min-w-[820px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="py-3 pl-5 pr-2 w-8"></th>
                      <th className="py-3 px-3">Pedido</th>
                      <th className="py-3 px-3">Cliente / Destino</th>
                      <th className="py-3 px-3">Origem</th>
                      <th className="py-3 px-3">Motorista</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Registro</th>
                      <th className="py-3 px-3">Valor</th>
                      <th className="py-3 pl-3 pr-5 text-right">Mapa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {paginatedDeliveries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="py-12 text-center text-sm text-slate-400"
                        >
                          Nenhuma entrega encontrada com os filtros
                          selecionados.
                        </td>
                      </tr>
                    ) : (
                      paginatedDeliveries.map((d) => {
                        const statusMeta = getDeliveryStatusMeta(d);
                        const summary = getProcessSummary(d.attempts);
                        const isPinned = pinnedDeliveryIds.includes(d.id);
                        const isFocused = selectedDeliveryId === d.id;
                        const isFromPreviousDay = !isSameDay(d.createdAt, now);
                        const addressLine = [
                          d.customer.neighborhood,
                          [d.customer.street, d.customer.number]
                            .filter(Boolean)
                            .join(", "),
                        ]
                          .filter(Boolean)
                          .join(" · ");

                        return (
                          <tr
                            key={d.id}
                            onClick={() => {
                              if (dragStateRef.current.didDrag) return;
                              goToDetails(d.id);
                            }}
                            className={`cursor-pointer transition-colors ${
                              isFocused || isPinned
                                ? "bg-blue-50/50"
                                : "hover:bg-slate-50/80"
                            }`}
                          >
                            <td
                              className="py-3.5 pl-5 pr-2"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTogglePinSelection(d.id);
                              }}
                            >
                              <button
                                type="button"
                                title={
                                  isPinned
                                    ? "Remover seleção do mapa"
                                    : "Selecionar para comparar no mapa"
                                }
                                className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                                  isPinned
                                    ? "bg-[#1A4B9F] border-[#1A4B9F] text-white"
                                    : "border-slate-300 bg-white hover:border-[#1A4B9F]"
                                }`}
                              >
                                {isPinned && (
                                  <Check size={11} strokeWidth={3} />
                                )}
                              </button>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span className="text-xs font-semibold text-slate-500">
                                #{d.id.substring(0, 5)}
                              </span>
                              {isFromPreviousDay && (
                                <span className="block text-[10px] font-bold text-amber-700 mt-0.5">
                                  Dia {formatShortDate(d.createdAt)}
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 px-3 max-w-[280px]">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-slate-800 capitalize text-sm">
                                  {d.customer.name}
                                </span>
                                {showMarketTags && (
                                  <MarketBadge name={d.market?.name} />
                                )}
                                {summary.postponeCount > 0 && (
                                  <span
                                    title={
                                      summary.lastPostponeReason ?? undefined
                                    }
                                    className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200"
                                  >
                                    <AlertTriangle size={10} />{" "}
                                    {summary.postponeCount}
                                  </span>
                                )}
                                {summary.wasReassigned && (
                                  <span
                                    title={
                                      summary.lastReassignmentReason ??
                                      "Reatribuída"
                                    }
                                    className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-50 text-[#1A4B9F] border border-indigo-200"
                                  >
                                    <RefreshCw size={10} />
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                {addressLine || "Endereço não informado"}
                              </p>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <OriginTag origin={d.origin} />
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              {d.driver ? (
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`w-6 h-6 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0 ${getAvatarColor(d.driver.name)}`}
                                    >
                                      {getInitials(d.driver.name)}
                                    </span>
                                    <span className="text-xs font-semibold text-slate-700 capitalize">
                                      {d.driver.name}
                                    </span>
                                  </div>
                                  {d.vehicle && (
                                    <span className="text-[10px] text-slate-400 pl-8 block mt-0.5">
                                      {d.vehicle.name} · {d.vehicle.plate}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div>
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                                    <UserX size={13} /> Não atribuído
                                  </span>
                                  {summary.lastPostponeDriver && (
                                    <span className="block text-[10px] font-semibold text-orange-700 mt-0.5">
                                      Último: {summary.lastPostponeDriver.name}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${statusMeta.badge}`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`}
                                />
                                {statusMeta.label}
                              </span>
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap text-xs font-medium text-slate-600">
                              {formatTime(d.createdAt)}
                            </td>

                            <td className="py-3.5 px-3 whitespace-nowrap">
                              <p className="text-xs font-bold text-slate-800">
                                {d.amount !== null && d.amount !== undefined
                                  ? formatBRL(d.amount)
                                  : "-"}
                              </p>
                              <p
                                className={`text-[10px] font-semibold ${
                                  d.isPaid
                                    ? "text-emerald-600"
                                    : "text-amber-700"
                                }`}
                              >
                                {d.isPaid ? "Pago" : "Cobrar"}
                                {d.paymentMethod
                                  ? ` · ${paymentMethodShort(d.paymentMethod)}`
                                  : ""}
                              </p>
                            </td>

                            <td
                              className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => handleFocusOnMap(d.id)}
                                title={
                                  isFocused
                                    ? "Voltar a mostrar todas no mapa"
                                    : "Localizar esta entrega no mapa"
                                }
                                className={`p-2 rounded-full transition-colors ${
                                  isFocused
                                    ? "bg-[#1A4B9F] text-white shadow-xs"
                                    : "text-slate-400 hover:text-[#1A4B9F] hover:bg-blue-50"
                                }`}
                              >
                                <MapPin size={16} />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 sm:px-5 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {filteredTableDeliveries.length === 0
                    ? "Nenhuma entrega"
                    : `Mostrando ${(safePage - 1) * ITEMS_PER_PAGE + 1}–${Math.min(
                        safePage * ITEMS_PER_PAGE,
                        filteredTableDeliveries.length,
                      )} de ${filteredTableDeliveries.length} entregas`}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="p-5">
              {Object.keys(viagensAgrupadas).length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">
                  Nenhuma viagem registrada para o filtro atual.
                </p>
              ) : (
                <div className="space-y-5">
                  {Object.entries(viagensAgrupadas).map(
                    ([driverName, viagens]) => (
                      <div
                        key={driverName}
                        className="border border-slate-200/80 rounded-xl p-4 bg-slate-50/50"
                      >
                        <h4 className="font-bold text-slate-800 capitalize mb-3 flex items-center gap-2 text-sm">
                          <span
                            className={`w-6 h-6 rounded-full ${getAvatarColor(driverName)} text-white flex items-center justify-center text-[10px] font-bold`}
                          >
                            {getInitials(driverName)}
                          </span>
                          Motorista: {driverName}
                        </h4>

                        <div className="space-y-3">
                          {viagens.map((viagem) => (
                            <div
                              key={viagem.id}
                              className="bg-white border border-slate-200 rounded-xl p-4"
                            >
                              <div className="flex flex-wrap gap-4 justify-between items-center mb-3 pb-3 border-b border-slate-100">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                      {viagem.aguardandoSaida
                                        ? "Aguardando saída"
                                        : `Viagem #${viagem.numero}`}
                                    </span>
                                    {viagem.estimado && (
                                      <span className="text-[10px] font-semibold text-slate-400">
                                        (estimado, sem GPS)
                                      </span>
                                    )}
                                    {!isSameDay(viagem.dataReferencia, now) && (
                                      <span className="font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full text-[10px]">
                                        Dia{" "}
                                        {formatShortDate(viagem.dataReferencia)}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-sm font-semibold text-slate-800 mt-1 flex items-center gap-2">
                                    {viagem.primeiraSaida
                                      ? `Saiu às ${formatTimeWithDate(viagem.primeiraSaida, now)}`
                                      : "Ainda no mercado"}
                                    {viagem.primeiraSaida && (
                                      <span className="text-slate-300">→</span>
                                    )}
                                    {viagem.retornoBase ? (
                                      <span className="text-emerald-700">
                                        Voltou às{" "}
                                        {formatTimeWithDate(
                                          viagem.retornoBase,
                                          now,
                                        )}
                                      </span>
                                    ) : viagem.aindaFora ? (
                                      <span className="text-[#1A4B9F] animate-pulse">
                                        Fora do mercado
                                      </span>
                                    ) : null}
                                  </div>
                                </div>

                                <div className="flex gap-5">
                                  <div className="text-center">
                                    <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">
                                      Tempo fora
                                    </div>
                                    <span
                                      className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                                        viagem.aindaFora
                                          ? "text-red-700 bg-red-50"
                                          : "text-[#1A4B9F] bg-blue-50"
                                      }`}
                                    >
                                      {viagem.primeiraSaida
                                        ? formatDuration(
                                            viagem.tempoForaMercado,
                                          )
                                        : "-"}
                                    </span>
                                  </div>
                                  <div className="text-center">
                                    <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">
                                      Entregas
                                    </div>
                                    <span className="text-xs font-bold text-slate-800 bg-slate-100 px-3 py-1 rounded-lg">
                                      {viagem.qtdEntregas}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="divide-y divide-slate-100">
                                {viagem.entregas.map((entrega, idx) => {
                                  const statusMeta =
                                    getDeliveryStatusMeta(entrega);
                                  return (
                                    <div
                                      key={entrega.id}
                                      onClick={() => goToDetails(entrega.id)}
                                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-2 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors"
                                    >
                                      <div className="flex items-center gap-2.5 flex-wrap">
                                        <span className="text-xs font-bold text-slate-300 w-4">
                                          {idx + 1}.
                                        </span>
                                        <span className="text-sm font-semibold text-slate-800 capitalize">
                                          {entrega.customer.name}
                                        </span>
                                        <span className="text-xs text-slate-400">
                                          ({entrega.customer.neighborhood})
                                        </span>
                                        <OriginTag origin={entrega.origin} />
                                        {showMarketTags && (
                                          <MarketBadge
                                            name={entrega.market?.name}
                                          />
                                        )}
                                        <VehicleTag vehicle={entrega.vehicle} />
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${statusMeta.badge}`}
                                        >
                                          <span
                                            className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`}
                                          />
                                          {statusMeta.label}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={(ev) => {
                                            ev.stopPropagation();
                                            handleFocusOnMap(entrega.id);
                                          }}
                                          className={`p-1.5 rounded-full transition-colors ${
                                            selectedDeliveryId === entrega.id
                                              ? "bg-[#1A4B9F] text-white"
                                              : "text-slate-400 hover:text-[#1A4B9F] hover:bg-blue-50"
                                          }`}
                                          title="Localizar no mapa"
                                        >
                                          <MapPin size={14} />
                                        </button>
                                        <ChevronRight
                                          size={15}
                                          className="text-slate-300"
                                        />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <AdminModals
        markets={markets}
        activeMarkets={activeMarkets}
        showMarketTags={showMarketTags}
        showHistoryModal={showHistoryModal}
        closeHistoryModal={closeHistoryModal}
        filters={filters}
        updateFilter={updateFilter}
        fetchHistory={fetchHistory}
        loadingHistory={loadingHistory}
        applyFiltersToDashboard={applyFiltersToDashboard}
        historyData={historyData}
        goToDetails={goToDetails}
        showVehicleModal={showVehicleModal}
        closeVehicleModal={() => {
          setShowVehicleModal(false);
          cancelEditVehicle();
        }}
        vehicles={vehicles}
        vehicleForm={vehicleForm}
        setVehicleForm={setVehicleForm}
        editingVehicleId={editingVehicleId}
        loadingVehicle={loadingVehicle}
        loadingVehiclesList={loadingVehiclesList}
        vehicleSearch={vehicleSearch}
        setVehicleSearch={setVehicleSearch}
        handleSaveVehicle={handleSaveVehicle}
        startEditVehicle={startEditVehicle}
        cancelEditVehicle={cancelEditVehicle}
        handleToggleVehicle={handleToggleVehicle}
        handleDeleteVehicle={handleDeleteVehicle}
        showMarketModal={showMarketModal}
        closeMarketModal={() => setShowMarketModal(false)}
        marketForm={marketForm}
        setMarketForm={setMarketForm}
        editingMarketId={editingMarketId}
        loadingMarket={loadingMarket}
        locating={locating}
        useMyLocation={useMyLocation}
        handleSaveMarket={handleSaveMarket}
        startEditMarket={startEditMarket}
        cancelEditMarket={cancelEditMarket}
        handleToggleMarket={handleToggleMarket}
        handleDeleteMarket={handleDeleteMarket}
        showCustomerModal={showCustomerModal}
        closeCustomerModal={() => {
          setShowCustomerModal(false);
          setEditingCustomer(null);
        }}
        customersList={customersList}
        loadingCustomers={loadingCustomers}
        deletingCustomerId={deletingCustomerId}
        customerFilters={customerFilters}
        setCustomerFilters={setCustomerFilters}
        editingCustomer={editingCustomer}
        customerEditForm={customerEditForm}
        setCustomerEditForm={setCustomerEditForm}
        savingCustomer={savingCustomer}
        startEditCustomer={startEditCustomer}
        cancelEditCustomer={cancelEditCustomer}
        handleSaveCustomer={handleSaveCustomer}
        handleDeleteCustomer={handleDeleteCustomer}
        showUserModal={showUserModal}
        closeUserModal={() => {
          setShowUserModal(false);
          cancelEditUser();
        }}
        usersList={usersList}
        newUser={newUser}
        setNewUser={setNewUser}
        editingUserId={editingUserId}
        loadingUser={loadingUser}
        userFilters={userFilters}
        setUserFilters={setUserFilters}
        handleSaveUser={handleSaveUser}
        handleChangeRole={handleChangeRole}
        startEditUser={startEditUser}
        cancelEditUser={cancelEditUser}
        handleDeleteUser={handleDeleteUser}
      />
    </div>
  );
}
