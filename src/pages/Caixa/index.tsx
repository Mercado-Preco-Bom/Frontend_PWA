import { useState, useEffect, useMemo, useRef } from "react";
import type { FormEvent, ReactNode } from "react";
import axios from "axios";
import {
  Search,
  Package,
  Plus,
  Minus,
  Clock,
  UserPlus,
  X,
  MapPin,
  Truck,
  WifiOff,
  FileText,
  CheckCircle2,
  Banknote,
  Pencil,
  Ban,
  Sprout,
  ChevronDown,
  Store,
  AlertTriangle,
  CalendarClock,
  Car,
  ClipboardList,
} from "lucide-react";
import { PaymentChips } from "../../components/ui/PaymentBadges";
import { formatBRL, parseMoney } from "../../utils/money";

type OrderOrigin = "STORE" | "DELIVERY";
type FormMode = "DELIVERY" | "TASK";
type ActiveTab = "PENDING" | "IN_TRANSIT" | "TASKS" | "CANCELED";

const TASK_PRESETS = [
  "Buscar galão de água",
  "Abastecer veículo",
  "Buscar mercadoria",
  "Ir ao banco / lotérica",
];

const CIDADES_VALE = [
  "Registro",
  "Jacupiranga",
  "Pariquera-Açu",
  "Sete Barras",
  "Juquiá",
  "Cajati",
  "Eldorado",
  "Miracatu",
  "Iguape",
  "Cananéia",
  "Ilha Comprida",
  "Outra",
];

const BAIRROS_REGISTRO = [
  "Agrocha",
  "Alay Correa",
  "Arapongal",
  "Bloco B",
  "Capinzal",
  "Carapiranga",
  "Centro",
  "Jardim América",
  "Jardim Brasil",
  "Jardim Caiçara",
  "Jardim das Palmeiras",
  "Jardim Eiji Matsumura",
  "Jardim Hatori",
  "Jardim Paulistano",
  "Jardim Planalto",
  "Jardim São Conrado",
  "Jardim São Paulo",
  "Nosso Teto",
  "Pedreira",
  "Serrote",
  "Vila Cabral",
  "Vila Flórida",
  "Vila Nova",
  "Vila Ponce",
  "Vila Ribeirópolis",
  "Vila Romão",
  "Vila São Francisco",
  "Vila Tupy",
  "Votupoca",
];

const CANCEL_REASONS = [
  "Cliente desistiu da compra",
  "Erro no lançamento do pedido",
  "Endereço incorreto / fora da área",
  "Cliente não encontrado",
  "Outro motivo",
];

const OTHER_REASON = "Outro motivo";

interface ViaCepResult {
  cep: string;
  logradouro: string;
  complemento: string;
  bairro: string;
  localidade: string;
  uf: string;
}

interface Customer {
  id: string;
  name: string;
  phone?: string | null;
  street?: string | null;
  number?: string | null;
  neighborhood?: string;
  reference?: string | null;
  isRural?: boolean;
  latitude?: number | null;
  longitude?: number | null;
}

interface User {
  id: string;
  name: string;
  role: string;
}

interface Vehicle {
  id: string;
  name: string;
  plate: string;
  active?: boolean;
}

interface DeliveryAttempt {
  id: string;
  action: string;
  reason: string;
  createdAt: string;
  driver?: { id: string; name: string } | null;
}

interface Delivery {
  id: string;
  boxCount: number;
  paymentMethod: string;
  changeFor: number | null;
  isPaid: boolean;
  amount: number | null;
  origin?: OrderOrigin;
  description: string | null;
  status: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  canceledAt?: string | null;
  cancelReason?: string | null;
  canceledBy?: { id: string; name: string; role?: string } | null;
  attempts?: DeliveryAttempt[];
  customer: Customer;
  driver: User | null;
  vehicle?: Vehicle | null;
}

interface DriverTask {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  priority?: boolean;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELED";
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  canceledAt: string | null;
  cancelReason: string | null;
  driverId: string | null;
  vehicleId: string | null;
  driver: { id: string; name: string } | null;
  vehicle?: Vehicle | null;
}

const SHOW_FINISHED_TAB = false;

let tempDeliverySeq = 0;
const createTempDeliveryId = () => `temp-${++tempDeliverySeq}`;

const getOrderOrigin = (origin?: OrderOrigin): OrderOrigin =>
  origin === "DELIVERY" ? "DELIVERY" : "STORE";

const isWaitingAssignment = (delivery: Delivery) =>
  delivery.status === "PENDING" || delivery.status === "POSTPONED";

const normalizeSearch = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const parseNeighborhoodAndCity = (neighborhood?: string | null) => {
  const raw = (neighborhood ?? "").trim();
  const match = raw.match(/^(.*)\(([^()]+)\)\s*$/);
  if (match) {
    const bairro = match[1].trim();
    const cidade = match[2].trim();
    const knownCity = CIDADES_VALE.find(
      (c) => c !== "Outra" && c.toLowerCase() === cidade.toLowerCase(),
    );
    return {
      selectedCity: knownCity ?? "Outra",
      customCity: knownCity ? "" : cidade,
      rawNeighborhood: bairro,
      isManualNeighborhood: true,
    };
  }

  const matchedBairro = BAIRROS_REGISTRO.find(
    (b) => b.toLowerCase() === raw.toLowerCase(),
  );
  return {
    selectedCity: "Registro",
    customCity: "",
    rawNeighborhood: matchedBairro ?? (raw || "Centro"),
    isManualNeighborhood: Boolean(raw && !matchedBairro),
  };
};

const getLoggedUserId = (): string | null => {
  const userKeys = ["@PrecoBom:user", "user", "@preco_bom:user"];
  for (const key of userKeys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (typeof parsed?.id === "string" && parsed.id.trim() !== "")
        return parsed.id;
    } catch {
      continue;
    }
  }

  const decodeJwtId = (rawToken: string): string | null => {
    try {
      const token = rawToken.replace(/^Bearer\s+/i, "").trim();
      const parts = token.split(".");
      if (parts.length !== 3) return null;
      const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(atob(base64));
      const id = payload?.id ?? payload?.userId ?? payload?.sub;
      return typeof id === "string" && id.trim() !== "" ? id : null;
    } catch {
      return null;
    }
  };

  const authHeader = axios.defaults.headers.common?.Authorization;
  if (typeof authHeader === "string") {
    const id = decodeJwtId(authHeader);
    if (id) return id;
  }

  const tokenKeys = ["@PrecoBom:token", "token", "@preco_bom:token"];
  for (const key of tokenKeys) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    const id = decodeJwtId(raw);
    if (id) return id;
  }

  return null;
};

const isSameDay = (iso: string, nowMs: number) =>
  new Date(iso).toDateString() === new Date(nowMs).toDateString();

const formatShortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  });

const formatOrderTime = (iso: string, nowMs: number) => {
  const time = new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (isSameDay(iso, nowMs)) return time;
  return `${formatShortDate(iso)} · ${time}`;
};

const getDeliveryDayInfo = (iso: string, nowMs: number) => {
  const date = new Date(iso);
  const current = new Date(nowMs);
  const startOfToday = new Date(
    current.getFullYear(),
    current.getMonth(),
    current.getDate(),
  ).getTime();
  const startOfTarget = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86400000);

  const shortDate = formatShortDate(iso);
  const time = date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (diffDays <= 0) {
    return {
      isPreviousDay: false,
      isYesterday: false,
      badgeLabel: null as string | null,
      bannerLabel: null as string | null,
    };
  }

  if (diffDays === 1) {
    return {
      isPreviousDay: true,
      isYesterday: true,
      badgeLabel: "DE ONTEM",
      bannerLabel: `Entrega de ONTEM (${shortDate}) às ${time}`,
    };
  }

  return {
    isPreviousDay: true,
    isYesterday: false,
    badgeLabel: `DIA ${shortDate}`,
    bannerLabel: `Entrega de ${shortDate} (há ${diffDays} dias) às ${time}`,
  };
};

const formatClock = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";

const formatElapsed = (iso: string, now: number) => {
  const minutes = Math.max(
    0,
    Math.floor((now - new Date(iso).getTime()) / 60000),
  );
  if (minutes < 1) return "agora há pouco";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
};

const formatStreet = (c: Customer) =>
  [c.street, c.number].filter(Boolean).join(", ") ||
  (c.isRural ? "Sítio / zona rural" : "");

const formatDestination = (c: Customer) =>
  [c.neighborhood, [c.street, c.number].filter(Boolean).join(", ")]
    .filter(Boolean)
    .join(" — ") || (c.isRural ? "Sítio / zona rural" : "");

const formatVehicleOption = (v: Vehicle) => `${v.name} · ${v.plate}`;

const METHOD_LABEL: Record<string, string> = {
  CASH: "Dinheiro",
  CREDIT_CARD: "Cartão",
  DEBIT_CARD: "Cartão",
  PIX: "Pix",
};
const METHOD_CODE: Record<string, string> = {
  Dinheiro: "CASH",
  Cartão: "CREDIT_CARD",
  Pix: "PIX",
};

type DriverState = "AVAILABLE" | "ASSIGNED" | "ON_ROUTE";

interface DriverStop {
  id: string;
  address: string;
  neighborhood: string;
  left: boolean;
  createdAt: string;
}

interface DriverStatus {
  driver: User;
  state: DriverState;
  departedAt: string | null;
  freeSince: string | null;
  currentVehicle: Vehicle | null;
  stops: DriverStop[];
  onRouteCount: number;
  queuedCount: number;
}

const summarizeStops = (stops: DriverStop[]) => {
  const counts = new Map<string, number>();
  stops.forEach((st) => {
    const key = st.neighborhood || "Sem bairro";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts.entries()]
    .map(([n, c]) => (c > 1 ? `${n} ×${c}` : n))
    .join(" · ");
};

interface CustomerSearchSelectProps {
  customers: Customer[];
  value: string;
  onChange: (customerId: string) => void;
  placeholder?: string;
  rightAction?: ReactNode;
  onCreateWithName?: (name: string) => void;
  onEditCustomer?: (customer: Customer) => void;
}

function CustomerSearchSelect({
  customers,
  value,
  onChange,
  placeholder = "Digite o nome do cliente...",
  rightAction,
  onCreateWithName,
  onEditCustomer,
}: CustomerSearchSelectProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [prevValue, setPrevValue] = useState(value);
  const [query, setQuery] = useState(() => {
    const initial = customers.find((c) => c.id === value);
    return initial ? initial.name : "";
  });

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === value) ?? null,
    [customers, value],
  );

  if (value !== prevValue) {
    setPrevValue(value);
    if (!value) {
      if (!open) setQuery("");
    } else {
      const found = customers.find((c) => c.id === value);
      if (found) setQuery(found.name);
    }
  }

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filteredCustomers = useMemo(() => {
    const term = normalizeSearch(query);
    const list = !term
      ? [...customers]
      : customers.filter((c) => {
          const name = normalizeSearch(c.name);
          const neighborhood = normalizeSearch(c.neighborhood ?? "");
          const street = normalizeSearch(c.street ?? "");
          return (
            name.includes(term) ||
            neighborhood.includes(term) ||
            street.includes(term)
          );
        });

    return list.sort((a, b) => {
      if (term) {
        const aName = normalizeSearch(a.name);
        const bName = normalizeSearch(b.name);
        const aStarts = aName.startsWith(term)
          ? 0
          : aName.includes(term)
            ? 1
            : 2;
        const bStarts = bName.startsWith(term)
          ? 0
          : bName.includes(term)
            ? 1
            : 2;
        if (aStarts !== bStarts) return aStarts - bStarts;
      }
      return a.name.localeCompare(b.name, "pt-BR");
    });
  }, [customers, query]);

  const visibleOptions = filteredCustomers.slice(0, 50);

  const handleSelect = (customer: Customer) => {
    onChange(customer.id);
    setQuery(customer.name);
    setOpen(false);
  };

  const handleClear = () => {
    onChange("");
    setQuery("");
    setOpen(true);
    inputRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="flex bg-white border border-gray-300 rounded-lg overflow-hidden focus-within:border-[#1A4B9F] focus-within:ring-1 focus-within:ring-[#1A4B9F] transition-all">
        <div className="pl-3 flex items-center justify-center">
          <Search size={16} className="text-gray-400" />
        </div>
        <input
          ref={inputRef}
          type="text"
          value={!open && selectedCustomer ? selectedCustomer.name : query}
          onFocus={() => {
            if (selectedCustomer) setQuery(selectedCustomer.name);
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            if (value) onChange("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="flex-1 min-w-0 p-3 outline-none text-base sm:text-sm text-gray-800 bg-transparent"
        />
        {(query || value) && (
          <button
            type="button"
            onClick={handleClear}
            title="Limpar busca"
            className="px-2 text-gray-400 hover:text-gray-600 flex items-center justify-center"
          >
            <X size={15} />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => !prev);
            if (!open) inputRef.current?.focus();
          }}
          title="Abrir lista de clientes"
          className="px-2.5 text-gray-400 hover:text-gray-600 flex items-center justify-center border-l border-gray-100"
        >
          <ChevronDown
            size={16}
            className={`transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
        {rightAction}
      </div>

      {open && (
        <div className="absolute z-40 mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-xl overflow-hidden">
          {visibleOptions.length === 0 ? (
            <div className="p-3 text-center space-y-2">
              <p className="text-xs text-gray-500">
                Nenhum cliente encontrado para "
                <span className="font-semibold">{query.trim()}</span>".
              </p>
              {onCreateWithName && query.trim() !== "" && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setOpen(false);
                    onCreateWithName(query.trim());
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1A4B9F] bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors"
                >
                  <UserPlus size={14} /> Cadastrar "{query.trim()}"
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="max-h-60 overflow-y-auto divide-y divide-gray-100">
                {visibleOptions.map((c) => {
                  const isSelected = c.id === value;
                  const destination = formatDestination(c);
                  return (
                    <li
                      key={c.id}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(c);
                      }}
                      className={`cursor-pointer px-3 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                        isSelected ? "bg-blue-50" : "hover:bg-gray-50"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm font-semibold truncate ${
                              isSelected ? "text-[#1A4B9F]" : "text-gray-800"
                            }`}
                          >
                            {c.name}
                          </span>
                          {c.isRural && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full shrink-0">
                              <Sprout size={10} /> SÍTIO
                            </span>
                          )}
                        </div>
                        {destination && (
                          <p className="text-[11px] text-gray-500 truncate mt-0.5">
                            {destination}
                          </p>
                        )}
                      </div>
                      {onEditCustomer && (
                        <button
                          type="button"
                          title={`Editar ${c.name}`}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setOpen(false);
                            onEditCustomer(c);
                          }}
                          className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-[#1A4B9F] bg-blue-50/80 hover:bg-blue-100 active:bg-blue-200 transition-colors"
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {filteredCustomers.length > 50 && (
                <div className="px-3 py-1.5 bg-gray-50 border-t border-gray-100 text-[11px] text-gray-500 text-center">
                  Mostrando 50 de {filteredCustomers.length} clientes. Digite
                  mais para filtrar.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {selectedCustomer && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#1A4B9F] bg-blue-50/70 border border-blue-100 rounded-lg px-2.5 py-2">
          <div className="flex items-start gap-1.5 min-w-0">
            <MapPin
              size={13}
              className="flex-shrink-0 text-[#E53E3E] mt-0.5"
            />
            <div className="min-w-0">
              <p className="truncate font-medium text-[11px] leading-snug">
                {formatDestination(selectedCustomer) || "Endereço não informado"}
              </p>
              {selectedCustomer.phone && (
                <p className="text-[10px] text-slate-500 truncate mt-0.5">
                  {selectedCustomer.phone}
                </p>
              )}
            </div>
          </div>
          {onEditCustomer && (
            <button
              type="button"
              onClick={() => onEditCustomer(selectedCustomer)}
              className="inline-flex items-center gap-1 shrink-0 font-bold text-[11px] text-[#1A4B9F] bg-white border border-blue-200 hover:bg-blue-100 active:bg-blue-200 px-2.5 py-1.5 rounded-md transition-colors"
            >
              <Pencil size={12} /> Editar
            </button>
          )}
        </div>
      )}

      {!selectedCustomer && query.trim() !== "" && !open && (
        <p className="mt-1.5 text-[11px] font-semibold text-amber-700">
          Clique no cliente desejado na lista para selecioná-lo.
        </p>
      )}
    </div>
  );
}

export function Caixa() {
  const [formMode, setFormMode] = useState<FormMode>("DELIVERY");

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [drivers, setDrivers] = useState<User[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedVehiclesByDelivery, setSelectedVehiclesByDelivery] = useState<
    Record<string, string>
  >({});

  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [origin, setOrigin] = useState<OrderOrigin>("STORE");
  const [volume, setVolume] = useState(1);
  const [payment, setPayment] = useState("Dinheiro");
  const [changeFor, setChangeFor] = useState("");
  const [isPaid, setIsPaid] = useState(false);
  const [amount, setAmount] = useState("");
  const [amountTouched, setAmountTouched] = useState(false);
  const [description, setDescription] = useState("");

  const [tasks, setTasks] = useState<DriverTask[]>([]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskLocation, setTaskLocation] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskDriverId, setTaskDriverId] = useState("");
  const [taskVehicleId, setTaskVehicleId] = useState("");
  const [taskPriority, setTaskPriority] = useState(false);
  const [loadingTask, setLoadingTask] = useState(false);
  const [editingTask, setEditingTask] = useState<DriverTask | null>(null);
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);
  const [editTaskForm, setEditTaskForm] = useState({
    title: "",
    location: "",
    description: "",
    driverId: "",
    vehicleId: "",
    priority: false,
  });

  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("PENDING");
  const [originFilter, setOriginFilter] = useState<"ALL" | OrderOrigin>("ALL");
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [expandedDrivers, setExpandedDrivers] = useState<Set<string>>(
    new Set(),
  );
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  const [editing, setEditing] = useState<Delivery | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    customerId: "",
    origin: "STORE" as OrderOrigin,
    boxCount: 1,
    payment: "Dinheiro",
    isPaid: false,
    amount: "",
    changeFor: "",
    description: "",
    driverId: "",
    vehicleId: "",
  });
  const [canceling, setCanceling] = useState<Delivery | null>(null);
  const [selectedCancelPreset, setSelectedCancelPreset] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [savingCancel, setSavingCancel] = useState(false);

  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(
    null,
  );
  const [loadingCustomer, setLoadingCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({
    name: "",
    phone: "",
    street: "",
    number: "",
    neighborhood: "Centro",
    reference: "",
  });
  const [isRural, setIsRural] = useState(false);

  const [selectedCity, setSelectedCity] = useState("Registro");
  const [customCity, setCustomCity] = useState("");
  const [rawNeighborhood, setRawNeighborhood] = useState("Centro");
  const [isManualNeighborhood, setIsManualNeighborhood] = useState(false);
  const [streetSuggestions, setStreetSuggestions] = useState<ViaCepResult[]>(
    [],
  );
  const [showSuggestions, setShowSuggestions] = useState(false);

  const isSavingOrderRef = useRef(false);

  const API_URL = import.meta.env.VITE_API_URL;
  const activeCityName =
    selectedCity === "Outra" ? customCity.trim() : selectedCity;

  useEffect(() => {
    let active = true;

    const loadCustomers = async () => {
      try {
        const response = await axios.get(`${API_URL}/customers`);
        if (active) setCustomers(response.data);
      } catch (error) {
        console.error("Erro ao buscar clientes:", error);
      }
    };

    const loadDeliveries = async () => {
      if (isSavingOrderRef.current) return;
      try {
        const response = await axios.get(`${API_URL}/deliveries`);
        if (active && !isSavingOrderRef.current) {
          setDeliveries(response.data);
          setIsOffline(false);
        }
      } catch (error) {
        if (active && axios.isAxiosError(error) && !error.response)
          setIsOffline(true);
      }
    };

    const loadTasks = async () => {
      try {
        const response = await axios.get(`${API_URL}/tasks`);
        if (active && Array.isArray(response.data)) {
          setTasks(response.data);
        }
      } catch (error) {
        console.error("Erro ao buscar tarefas:", error);
      }
    };

    const loadDrivers = async () => {
      try {
        const response = await axios.get(`${API_URL}/users`);
        if (active)
          setDrivers(response.data.filter((u: User) => u.role === "DRIVER"));
      } catch (error) {
        console.error("Erro ao buscar motoristas:", error);
      }
    };

    const loadVehicles = async () => {
      try {
        const response = await axios.get(`${API_URL}/vehicles`, {
          params: { active: "true" },
        });
        if (active) {
          setVehicles(Array.isArray(response.data) ? response.data : []);
        }
      } catch (error) {
        console.error("Erro ao buscar veículos:", error);
      }
    };

    const syncOffline = async () => {
      const pending = JSON.parse(
        localStorage.getItem("@PrecoBom:offline_deliveries") || "[]",
      );
      if (pending.length === 0) return;

      const remaining = [];
      for (const p of pending) {
        try {
          await axios.post(`${API_URL}/deliveries`, p);
        } catch (e) {
          if (axios.isAxiosError(e) && !e.response) remaining.push(p);
        }
      }
      localStorage.setItem(
        "@PrecoBom:offline_deliveries",
        JSON.stringify(remaining),
      );
      if (pending.length !== remaining.length) await loadDeliveries();
    };

    void loadCustomers();
    void loadDeliveries();
    void loadTasks();
    void loadDrivers();
    void loadVehicles();

    const interval = setInterval(() => {
      if (!document.hidden) {
        void loadDeliveries();
        void loadTasks();
      }
    }, 12000);
    const clock = setInterval(() => setNow(Date.now()), 30000);
    const syncInterval = setInterval(() => {
      void syncOffline();
    }, 10000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void loadDeliveries();
        void loadTasks();
        void loadVehicles();
      }
    };
    const handleOnline = () => {
      setIsOffline(false);
      void syncOffline();
      void loadTasks();
      void loadVehicles();
    };
    const handleOffline = () => setIsOffline(true);

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      active = false;
      clearInterval(interval);
      clearInterval(clock);
      clearInterval(syncInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [API_URL]);

  const computedNeighborhood = useMemo(() => {
    const bairroLimpo = rawNeighborhood.trim();
    if (!bairroLimpo) return "";
    if (selectedCity === "Registro") return bairroLimpo;
    if (activeCityName) return `${bairroLimpo} (${activeCityName})`;
    return bairroLimpo;
  }, [rawNeighborhood, selectedCity, activeCityName]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      if (
        newCustomer.street.trim().length >= 3 &&
        activeCityName &&
        selectedCity !== "Outra" &&
        showSuggestions
      ) {
        try {
          const res = await fetch(
            `https://viacep.com.br/ws/SP/${encodeURIComponent(activeCityName)}/${encodeURIComponent(newCustomer.street.trim())}/json/`,
          );
          if (res.ok && active) {
            const data = await res.json();
            if (Array.isArray(data)) setStreetSuggestions(data.slice(0, 6));
          }
        } catch (error) {
          console.error("Erro ao buscar sugestões de rua:", error);
        }
      } else if (active) {
        setStreetSuggestions([]);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [newCustomer.street, activeCityName, selectedCity, showSuggestions]);

  const handleCityChange = (city: string) => {
    setSelectedCity(city);
    setStreetSuggestions([]);
    setIsManualNeighborhood(false);
    setRawNeighborhood(city === "Registro" ? "Centro" : "");
  };

  const handleSelectSuggestion = (item: ViaCepResult) => {
    setShowSuggestions(false);
    setStreetSuggestions([]);
    if (item.logradouro)
      setNewCustomer((prev) => ({ ...prev, street: item.logradouro }));
    if (item.bairro) {
      const matchedBairro = BAIRROS_REGISTRO.find(
        (b) => b.toLowerCase() === item.bairro.toLowerCase(),
      );
      if (selectedCity === "Registro" && matchedBairro) {
        setIsManualNeighborhood(false);
        setRawNeighborhood(matchedBairro);
      } else {
        setIsManualNeighborhood(selectedCity === "Registro");
        setRawNeighborhood(item.bairro);
      }
    }
  };

  const openNewCustomerModal = (prefillName = "") => {
    setEditingCustomerId(null);
    setIsRural(false);
    setNewCustomer({
      name: prefillName,
      phone: "",
      street: "",
      number: "",
      neighborhood: "Centro",
      reference: "",
    });
    setSelectedCity("Registro");
    setCustomCity("");
    setRawNeighborhood("Centro");
    setIsManualNeighborhood(false);
    setStreetSuggestions([]);
    setShowSuggestions(false);
    setShowCustomerModal(true);
  };

  const openEditCustomerModal = (customer: Customer) => {
    const parsed = parseNeighborhoodAndCity(customer.neighborhood);
    setEditingCustomerId(customer.id);
    setIsRural(Boolean(customer.isRural));
    setNewCustomer({
      name: customer.name ?? "",
      phone: customer.phone ?? "",
      street: customer.street ?? "",
      number: customer.number ?? "",
      neighborhood: customer.neighborhood ?? "Centro",
      reference: customer.reference ?? "",
    });
    setSelectedCity(parsed.selectedCity);
    setCustomCity(parsed.customCity);
    setRawNeighborhood(parsed.rawNeighborhood);
    setIsManualNeighborhood(parsed.isManualNeighborhood);
    setStreetSuggestions([]);
    setShowSuggestions(false);
    setShowCustomerModal(true);
  };

  const resetCustomerModal = () => {
    setEditingCustomerId(null);
    setIsRural(false);
    setNewCustomer({
      name: "",
      phone: "",
      street: "",
      number: "",
      neighborhood: "Centro",
      reference: "",
    });
    setSelectedCity("Registro");
    setCustomCity("");
    setRawNeighborhood("Centro");
    setIsManualNeighborhood(false);
    setStreetSuggestions([]);
    setShowSuggestions(false);
    setShowCustomerModal(false);
  };

  const handleCreateCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCustomer.name.trim()) return alert("Por favor, informe o nome.");
    if (!computedNeighborhood) return alert("Por favor, informe o bairro.");
    if (!isRural && (!newCustomer.street.trim() || !newCustomer.number.trim())) {
      return alert("Informe a rua e o número (ou marque como sítio).");
    }

    setLoadingCustomer(true);
    const payload = {
      name: newCustomer.name.trim(),
      phone: newCustomer.phone.trim() || null,
      street: newCustomer.street.trim() || null,
      number: newCustomer.number.trim() || null,
      neighborhood: computedNeighborhood,
      reference: newCustomer.reference.trim() || null,
      isRural,
    };

    try {
      if (editingCustomerId) {
        const response = await axios.put(
          `${API_URL}/customers/${editingCustomerId}`,
          payload,
        );
        const updated: Customer = response.data;
        setCustomers((prev) =>
          prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)),
        );
        setDeliveries((prev) =>
          prev.map((d) =>
            d.customer.id === updated.id
              ? { ...d, customer: { ...d.customer, ...updated } }
              : d,
          ),
        );
        setEditing((prev) =>
          prev && prev.customer.id === updated.id
            ? { ...prev, customer: { ...prev.customer, ...updated } }
            : prev,
        );
      } else {
        const response = await axios.post(`${API_URL}/customers`, payload);
        setCustomers((prev) => [...prev, response.data]);
        setSelectedCustomerId(response.data.id);
      }
      resetCustomerModal();
    } catch (error) {
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(
        msg ||
          (editingCustomerId
            ? "Erro ao atualizar cliente."
            : "Erro ao cadastrar cliente. Verifique se preencheu tudo."),
      );
    } finally {
      setLoadingCustomer(false);
    }
  };

  const resetTaskForm = () => {
    setTaskTitle("");
    setTaskLocation("");
    setTaskDescription("");
    setTaskDriverId("");
    setTaskVehicleId("");
    setTaskPriority(false);
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      return alert("Informe o que o motorista precisa fazer.");
    }

    setLoadingTask(true);
    try {
      const response = await axios.post(`${API_URL}/tasks`, {
        title: taskTitle.trim(),
        location: taskLocation.trim() || null,
        description: taskDescription.trim() || null,
        driverId: taskDriverId || null,
        vehicleId: taskVehicleId || null,
        priority: taskPriority,
      });
      setTasks((prev) => [...prev, response.data]);
      resetTaskForm();
      setActiveTab("TASKS");
    } catch (error) {
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao registrar tarefa.");
    } finally {
      setLoadingTask(false);
    }
  };

  const handleAssignTaskDriver = async (task: DriverTask, driverId: string) => {
    const nextDriver = drivers.find((d) => d.id === driverId) ?? null;
    const previous = tasks;
    setTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? {
              ...item,
              driverId: driverId || null,
              driver: nextDriver
                ? { id: nextDriver.id, name: nextDriver.name }
                : null,
              status: item.status === "IN_PROGRESS" ? "PENDING" : item.status,
            }
          : item,
      ),
    );
    try {
      const response = await axios.put(`${API_URL}/tasks/${task.id}`, {
        driverId: driverId || null,
      });
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? response.data : item)),
      );
    } catch (error) {
      setTasks(previous);
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao atribuir motorista à tarefa.");
    }
  };

  const handleAssignTaskVehicle = async (
    task: DriverTask,
    vehicleId: string,
  ) => {
    const nextVehicle = vehicles.find((v) => v.id === vehicleId) ?? null;
    const previous = tasks;
    setTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? {
              ...item,
              vehicleId: vehicleId || null,
              vehicle: nextVehicle,
            }
          : item,
      ),
    );
    try {
      const response = await axios.put(`${API_URL}/tasks/${task.id}`, {
        vehicleId: vehicleId || null,
      });
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? response.data : item)),
      );
    } catch (error) {
      setTasks(previous);
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao alterar veículo da tarefa.");
    }
  };

  const openEditTask = (task: DriverTask) => {
    setEditingTask(task);
    setEditTaskForm({
      title: task.title,
      location: task.location ?? "",
      description: task.description ?? "",
      driverId: task.driver?.id ?? "",
      vehicleId: task.vehicle?.id ?? "",
      priority: Boolean(task.priority),
    });
  };

  const handleSaveTaskEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    if (!editTaskForm.title.trim()) {
      return alert("Informe o título da tarefa.");
    }

    setSavingTaskEdit(true);
    try {
      const response = await axios.put(`${API_URL}/tasks/${editingTask.id}`, {
        title: editTaskForm.title.trim(),
        location: editTaskForm.location.trim() || null,
        description: editTaskForm.description.trim() || null,
        driverId: editTaskForm.driverId || null,
        vehicleId: editTaskForm.vehicleId || null,
        priority: editTaskForm.priority,
      });
      setTasks((prev) =>
        prev.map((item) => (item.id === editingTask.id ? response.data : item)),
      );
      setEditingTask(null);
    } catch (error) {
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao salvar tarefa.");
    } finally {
      setSavingTaskEdit(false);
    }
  };

  const handleFinishTaskFromCashier = async (task: DriverTask) => {
    const previous = tasks;
    setTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? {
              ...item,
              status: "COMPLETED",
              finishedAt: new Date().toISOString(),
            }
          : item,
      ),
    );
    try {
      const response = await axios.put(`${API_URL}/tasks/${task.id}/finish`);
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? response.data : item)),
      );
    } catch (error) {
      setTasks(previous);
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao concluir tarefa.");
    }
  };

  const handleCancelTask = async (task: DriverTask) => {
    const ok = window.confirm(`Cancelar a tarefa "${task.title}"?`);
    if (!ok) return;

    const previous = tasks;
    setTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? {
              ...item,
              status: "CANCELED",
              canceledAt: new Date().toISOString(),
            }
          : item,
      ),
    );
    try {
      const response = await axios.put(`${API_URL}/tasks/${task.id}/cancel`, {
        reason: "Cancelada pelo caixa",
      });
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? response.data : item)),
      );
    } catch (error) {
      setTasks(previous);
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao cancelar tarefa.");
    }
  };

  const resetForm = () => {
    setOrigin("STORE");
    setVolume(1);
    setPayment("Dinheiro");
    setChangeFor("");
    setDescription("");
    setSelectedCustomerId("");
    setIsPaid(false);
    setAmount("");
    setAmountTouched(false);
  };

  const parsedAmount = parseMoney(amount);
  const parsedChange = parseMoney(changeFor);
  const amountMissing = !isPaid && (parsedAmount === null || parsedAmount <= 0);
  const showAmountError = amountMissing && amountTouched;
  const showChangeField = !isPaid && payment === "Dinheiro";

  const handleSelectPaid = (paid: boolean) => {
    setIsPaid(paid);
    if (paid) setChangeFor("");
  };

  const handleRegistrarPedido = async () => {
    if (!selectedCustomerId) return alert("Por favor, selecione um cliente!");

    if (!isPaid && amountMissing) {
      setAmountTouched(true);
      return alert(
        "Informe o valor a cobrar do cliente. O motorista precisa saber quanto cobrar, inclusive no Pix.",
      );
    }

    if (isPaid && amount.trim() !== "" && parsedAmount === null) {
      setAmountTouched(true);
      return alert("O valor informado é inválido.");
    }

    if (showChangeField && changeFor.trim() !== "") {
      if (parsedChange === null) return alert("O valor do troco é inválido.");
      if (parsedAmount !== null && parsedChange < parsedAmount) {
        return alert("O troco deve ser maior ou igual ao valor a cobrar.");
      }
    }

    const customerObj = customers.find((c) => c.id === selectedCustomerId);
    if (!customerObj) return alert("Cliente não encontrado.");

    setLoading(true);
    isSavingOrderRef.current = true;

    const methodMap: Record<string, string> = {
      Dinheiro: "CASH",
      Cartão: "CREDIT_CARD",
      Pix: "PIX",
    };
    const payload = {
      customerId: selectedCustomerId,
      origin,
      boxCount: volume,
      paymentMethod: methodMap[payment],
      isPaid,
      amount: parsedAmount,
      changeFor: showChangeField && parsedChange !== null ? parsedChange : null,
      description: description.trim() || null,
    };

    const tempId = createTempDeliveryId();
    const optimisticDelivery: Delivery = {
      id: tempId,
      boxCount: payload.boxCount,
      paymentMethod: payload.paymentMethod,
      changeFor: payload.changeFor,
      isPaid: payload.isPaid,
      amount: payload.amount,
      origin: payload.origin,
      description: payload.description,
      status: "PENDING",
      createdAt: new Date().toISOString(),
      startedAt: null,
      finishedAt: null,
      customer: customerObj,
      driver: null,
      vehicle: null,
      attempts: [],
    };

    setDeliveries((prev) => [optimisticDelivery, ...prev]);
    resetForm();
    setActiveTab("PENDING");

    try {
      const response = await axios.post(`${API_URL}/deliveries`, payload);
      const created: Delivery = {
        ...optimisticDelivery,
        ...response.data,
        status: response.data.status ?? optimisticDelivery.status,
        createdAt: response.data.createdAt ?? optimisticDelivery.createdAt,
        customer: response.data.customer ?? customerObj,
        driver: response.data.driver ?? null,
        vehicle: response.data.vehicle ?? null,
        attempts: response.data.attempts ?? [],
      };
      setDeliveries((prev) => {
        const withoutTemp = prev.filter((item) => item.id !== tempId);
        const alreadyExists = withoutTemp.some(
          (item) => item.id === created.id,
        );
        return alreadyExists
          ? withoutTemp.map((item) => (item.id === created.id ? created : item))
          : [created, ...withoutTemp];
      });
    } catch (error) {
      setDeliveries((prev) => prev.filter((item) => item.id !== tempId));
      if (axios.isAxiosError(error) && !error.response) {
        const pending = JSON.parse(
          localStorage.getItem("@PrecoBom:offline_deliveries") || "[]",
        );
        pending.push(payload);
        localStorage.setItem(
          "@PrecoBom:offline_deliveries",
          JSON.stringify(pending),
        );
        alert(
          "Sem internet! Pedido salvo no caixa e será enviado automaticamente quando a rede voltar.",
        );
      } else {
        alert("Erro ao registrar pedido.");
      }
    } finally {
      isSavingOrderRef.current = false;
      setLoading(false);
    }
  };

  const handleSelectDraftVehicle = (deliveryId: string, vehicleId: string) => {
    setSelectedVehiclesByDelivery((prev) => ({
      ...prev,
      [deliveryId]: vehicleId,
    }));
  };

  const handleChangeDriver = async (
    delivery: Delivery,
    newDriverId: string,
    explicitVehicleId?: string,
  ) => {
    if (delivery.id.startsWith("temp-")) return;
    const isPostponed = delivery.status === "POSTPONED";

    if (!isPostponed && (delivery.driver?.id ?? "") === newDriverId) return;

    const resolvedVehicleId = !newDriverId
      ? null
      : isPostponed
        ? explicitVehicleId || selectedVehiclesByDelivery[delivery.id] || ""
        : explicitVehicleId ||
          delivery.vehicle?.id ||
          selectedVehiclesByDelivery[delivery.id] ||
          "";

    if (newDriverId && !resolvedVehicleId) {
      alert(
        isPostponed
          ? "Selecione o veículo novamente antes de reatribuir a entrega adiada."
          : "Selecione um veículo antes de atribuir o motorista.",
      );
      return;
    }

    if (delivery.startedAt) {
      const ok = window.confirm(
        `Esta entrega já saiu com ${delivery.driver?.name.split(" ")[0] ?? "o motorista"}. ` +
          'Ao trocar, ela volta para "aguardando saída" com o novo motorista. Continuar?',
      );
      if (!ok) return;
    }

    const nextDriver = drivers.find((d) => d.id === newDriverId) ?? null;
    const nextVehicle = resolvedVehicleId
      ? (vehicles.find((v) => v.id === resolvedVehicleId) ??
        (delivery.vehicle?.id === resolvedVehicleId ? delivery.vehicle : null))
      : null;
    const previousDeliveries = deliveries;

    setDeliveries((prev) =>
      prev.map((item) =>
        item.id === delivery.id
          ? {
              ...item,
              driver: nextDriver,
              vehicle: newDriverId ? nextVehicle : null,
              status: newDriverId ? "IN_TRANSIT" : "PENDING",
              startedAt: null,
            }
          : item,
      ),
    );

    try {
      const response = await axios.put(`${API_URL}/deliveries/${delivery.id}`, {
        driverId: newDriverId || null,
        vehicleId: newDriverId ? resolvedVehicleId : null,
      });
      setDeliveries((prev) =>
        prev.map((item) => (item.id === delivery.id ? response.data : item)),
      );
      setSelectedVehiclesByDelivery((prev) => {
        if (!(delivery.id in prev)) return prev;
        const next = { ...prev };
        delete next[delivery.id];
        return next;
      });
    } catch (error) {
      setDeliveries(previousDeliveries);
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao atribuir motorista e veículo.");
    }
  };

  const handleChangeVehicle = async (
    delivery: Delivery,
    newVehicleId: string,
  ) => {
    if (delivery.id.startsWith("temp-")) return;

    if (!delivery.driver || delivery.status === "POSTPONED") {
      handleSelectDraftVehicle(delivery.id, newVehicleId);
      return;
    }

    if (!newVehicleId) {
      alert("Uma entrega atribuída precisa ter um veículo selecionado.");
      return;
    }

    if ((delivery.vehicle?.id ?? "") === newVehicleId) return;

    const nextVehicle = vehicles.find((v) => v.id === newVehicleId) ?? null;
    const previousDeliveries = deliveries;

    setDeliveries((prev) =>
      prev.map((item) =>
        item.id === delivery.id ? { ...item, vehicle: nextVehicle } : item,
      ),
    );

    try {
      const response = await axios.put(`${API_URL}/deliveries/${delivery.id}`, {
        vehicleId: newVehicleId,
      });
      setDeliveries((prev) =>
        prev.map((item) => (item.id === delivery.id ? response.data : item)),
      );
    } catch (error) {
      setDeliveries(previousDeliveries);
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao trocar o veículo.");
    }
  };

  const openEdit = (d: Delivery) => {
    if (d.id.startsWith("temp-")) return;
    const isPostponed = d.status === "POSTPONED";
    setEditing(d);
    setEditForm({
      customerId: d.customer.id,
      origin: getOrderOrigin(d.origin),
      boxCount: d.boxCount || 1,
      payment: METHOD_LABEL[d.paymentMethod] ?? "Dinheiro",
      isPaid: Boolean(d.isPaid),
      amount:
        d.amount !== null && d.amount !== undefined
          ? String(d.amount).replace(".", ",")
          : "",
      changeFor: d.changeFor ? String(d.changeFor).replace(".", ",") : "",
      description: d.description ?? "",
      driverId: isPostponed ? "" : (d.driver?.id ?? ""),
      vehicleId: isPostponed
        ? (selectedVehiclesByDelivery[d.id] ?? "")
        : (d.vehicle?.id ?? ""),
    });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editForm.customerId) return alert("Por favor, selecione um cliente.");

    if (editForm.driverId && !editForm.vehicleId) {
      return alert("Selecione um veículo para atribuir a entrega.");
    }

    const amountValue = parseMoney(editForm.amount);
    const changeValue = parseMoney(editForm.changeFor);
    const cash = !editForm.isPaid && editForm.payment === "Dinheiro";

    if (!editForm.isPaid && (amountValue === null || amountValue <= 0)) {
      return alert("Informe o valor a cobrar do cliente.");
    }
    if (
      editForm.isPaid &&
      editForm.amount.trim() !== "" &&
      amountValue === null
    ) {
      return alert("O valor informado é inválido.");
    }
    if (cash && editForm.changeFor.trim() !== "") {
      if (changeValue === null) return alert("O valor do troco é inválido.");
      if (amountValue !== null && changeValue < amountValue) {
        return alert("O troco deve ser maior ou igual ao valor a cobrar.");
      }
    }
    if (editing.startedAt && (editing.driver?.id ?? "") !== editForm.driverId) {
      const ok = window.confirm(
        'Trocar o motorista de uma entrega que já saiu faz ela voltar para "aguardando saída". Continuar?',
      );
      if (!ok) return;
    }

    const targetId = editing.id;
    const nextCustomer =
      customers.find((c) => c.id === editForm.customerId) ?? editing.customer;
    const nextDriver = drivers.find((d) => d.id === editForm.driverId) ?? null;
    const nextVehicle = editForm.driverId
      ? (vehicles.find((v) => v.id === editForm.vehicleId) ??
        (editing.vehicle?.id === editForm.vehicleId ? editing.vehicle : null))
      : null;
    const driverChanged =
      (editing.driver?.id ?? "") !== editForm.driverId ||
      (editing.status === "POSTPONED" && Boolean(editForm.driverId));
    const previousDeliveries = deliveries;

    const payload = {
      customerId: editForm.customerId,
      origin: editForm.origin,
      boxCount: Math.max(1, editForm.boxCount || 1),
      paymentMethod: METHOD_CODE[editForm.payment],
      isPaid: editForm.isPaid,
      amount: amountValue,
      changeFor: cash && changeValue !== null ? changeValue : null,
      description: editForm.description.trim() || null,
      driverId: editForm.driverId || null,
      vehicleId: editForm.driverId ? editForm.vehicleId : null,
    };

    setSavingEdit(true);
    setEditing(null);
    setDeliveries((prev) =>
      prev.map((item) =>
        item.id === targetId
          ? {
              ...item,
              customer: nextCustomer,
              origin: payload.origin,
              boxCount: payload.boxCount,
              paymentMethod: payload.paymentMethod,
              isPaid: payload.isPaid,
              amount: payload.amount,
              changeFor: payload.changeFor,
              description: payload.description,
              driver: nextDriver,
              vehicle: nextVehicle,
              ...(driverChanged
                ? {
                    status: payload.driverId ? "IN_TRANSIT" : "PENDING",
                    startedAt: null,
                  }
                : {}),
            }
          : item,
      ),
    );

    try {
      const response = await axios.put(
        `${API_URL}/deliveries/${targetId}`,
        payload,
      );
      setDeliveries((prev) =>
        prev.map((item) => (item.id === targetId ? response.data : item)),
      );
      setSelectedVehiclesByDelivery((prev) => {
        if (!(targetId in prev)) return prev;
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
    } catch (error) {
      setDeliveries(previousDeliveries);
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao salvar a entrega.");
    } finally {
      setSavingEdit(false);
    }
  };

  const openCancelModal = (delivery: Delivery) => {
    if (delivery.id.startsWith("temp-")) return;
    setCanceling(delivery);
    setSelectedCancelPreset("");
    setCancelReason("");
    setCancelError("");
  };

  const closeCancelModal = () => {
    if (savingCancel) return;
    setCanceling(null);
    setSelectedCancelPreset("");
    setCancelReason("");
    setCancelError("");
  };

  const buildFinalCancelReason = () => {
    const typed = cancelReason.trim();
    if (!selectedCancelPreset || selectedCancelPreset === OTHER_REASON) {
      return typed;
    }
    return typed ? `${selectedCancelPreset} — ${typed}` : selectedCancelPreset;
  };

  const finalCancelReason = buildFinalCancelReason();
  const canConfirmCancel = finalCancelReason.length >= 5 && !savingCancel;

  const handleConfirmCancel = async () => {
    if (!canceling) return;
    if (finalCancelReason.length < 5) {
      setCancelError(
        "Selecione um motivo ou escreva uma justificativa com pelo menos 5 caracteres.",
      );
      return;
    }

    const targetId = canceling.id;
    const reasonToSend = finalCancelReason;
    const previousDeliveries = deliveries;

    setSavingCancel(true);
    setCancelError("");
    setCanceling(null);
    setSelectedCancelPreset("");
    setCancelReason("");

    setDeliveries((prev) =>
      prev.map((item) =>
        item.id === targetId
          ? {
              ...item,
              status: "CANCELED",
              cancelReason: reasonToSend,
              canceledAt: new Date().toISOString(),
            }
          : item,
      ),
    );

    try {
      const response = await axios.put(
        `${API_URL}/deliveries/${targetId}/cancel`,
        {
          reason: reasonToSend,
          canceledById: getLoggedUserId(),
        },
      );
      setDeliveries((prev) =>
        prev.map((item) => (item.id === targetId ? response.data : item)),
      );
    } catch (error) {
      setDeliveries(previousDeliveries);
      const msg = axios.isAxiosError<{ error?: string }>(error)
        ? error.response?.data?.error
        : undefined;
      alert(msg || "Erro ao cancelar a entrega.");
    } finally {
      setSavingCancel(false);
    }
  };

  const todayKey = new Date(now).toDateString();
  const visibleDeliveries = deliveries.filter((d) => {
    const isToday = new Date(d.createdAt).toDateString() === todayKey;
    if (!isToday && d.status === "DELIVERED") return false;
    if (!SHOW_FINISHED_TAB && d.status === "DELIVERED") return false;
    if (d.status === "CANCELED" && !isToday) return false;
    return true;
  });

  const tabDeliveries = visibleDeliveries.filter((d) =>
    activeTab === "PENDING" ? isWaitingAssignment(d) : d.status === activeTab,
  );

  const countAllOrigins = tabDeliveries.length;
  const countStoreOrigin = tabDeliveries.filter(
    (d) => getOrderOrigin(d.origin) === "STORE",
  ).length;
  const countDeliveryOrigin = tabDeliveries.filter(
    (d) => getOrderOrigin(d.origin) === "DELIVERY",
  ).length;

  const originFilteredDeliveries =
    originFilter === "ALL"
      ? visibleDeliveries
      : visibleDeliveries.filter(
          (d) => getOrderOrigin(d.origin) === originFilter,
        );

  const filteredDeliveries = originFilteredDeliveries
    .filter((d) =>
      activeTab === "PENDING" ? isWaitingAssignment(d) : d.status === activeTab,
    )
    .sort((a, b) => {
      if (activeTab === "CANCELED") {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (activeTab === "PENDING") {
        const aPostponed = a.status === "POSTPONED" ? 0 : 1;
        const bPostponed = b.status === "POSTPONED" ? 0 : 1;
        if (aPostponed !== bPostponed) return aPostponed - bPostponed;
      }
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

  const visibleTasks = useMemo(() => {
    const list = tasks.filter((t) => {
      if (t.status === "PENDING" || t.status === "IN_PROGRESS") return true;
      return isSameDay(t.finishedAt ?? t.canceledAt ?? t.createdAt, now);
    });
    const isOpen = (status: DriverTask["status"]) =>
      status === "PENDING" || status === "IN_PROGRESS";
    const statusWeight = (status: DriverTask["status"]) => {
      if (status === "IN_PROGRESS") return 0;
      if (status === "PENDING") return 1;
      if (status === "COMPLETED") return 2;
      return 3;
    };
    return list.sort((a, b) => {
      const aOpen = isOpen(a.status);
      const bOpen = isOpen(b.status);
      if (aOpen !== bOpen) return aOpen ? -1 : 1;
      if (aOpen && bOpen) {
        const aPriority = a.priority ? 0 : 1;
        const bPriority = b.priority ? 0 : 1;
        if (aPriority !== bPriority) return aPriority - bPriority;
      }
      const weightDiff = statusWeight(a.status) - statusWeight(b.status);
      if (weightDiff !== 0) return weightDiff;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [tasks, now]);

  const countOpenTasks = visibleTasks.filter(
    (t) => t.status === "PENDING" || t.status === "IN_PROGRESS",
  ).length;
  const countPriorityTasks = visibleTasks.filter(
    (t) =>
      Boolean(t.priority) &&
      (t.status === "PENDING" || t.status === "IN_PROGRESS"),
  ).length;

  const countPending =
    originFilteredDeliveries.filter(isWaitingAssignment).length;
  const countPostponed = originFilteredDeliveries.filter(
    (d) => d.status === "POSTPONED",
  ).length;
  const countTransit = originFilteredDeliveries.filter(
    (d) => d.status === "IN_TRANSIT",
  ).length;
  const countCanceled = originFilteredDeliveries.filter(
    (d) => d.status === "CANCELED",
  ).length;

  const previousDayInTabCount = filteredDeliveries.filter(
    (d) => getDeliveryDayInfo(d.createdAt, now).isPreviousDay,
  ).length;
  const yesterdayInTabCount = filteredDeliveries.filter(
    (d) => getDeliveryDayInfo(d.createdAt, now).isYesterday,
  ).length;

  const driverStatuses = useMemo<DriverStatus[]>(() => {
    return drivers.map((driver) => {
      const mine = deliveries.filter((d) => d.driver?.id === driver.id);
      const open = mine.filter((d) => d.status === "IN_TRANSIT");
      const onRoute = open
        .filter((d) => d.startedAt)
        .sort(
          (a, b) =>
            new Date(a.startedAt!).getTime() - new Date(b.startedAt!).getTime(),
        );
      const queued = open.filter((d) => !d.startedAt);
      const lastFinished = mine
        .filter(
          (d) =>
            d.status === "DELIVERED" &&
            d.finishedAt &&
            new Date(d.finishedAt).toDateString() === todayKey,
        )
        .sort(
          (a, b) =>
            new Date(b.finishedAt!).getTime() -
            new Date(a.finishedAt!).getTime(),
        )[0];

      const state: DriverState =
        onRoute.length > 0
          ? "ON_ROUTE"
          : queued.length > 0
            ? "ASSIGNED"
            : "AVAILABLE";
      const toStop = (d: Delivery, left: boolean): DriverStop => ({
        id: d.id,
        address: formatDestination(d.customer),
        neighborhood: d.customer.neighborhood ?? "",
        left,
        createdAt: d.createdAt,
      });

      return {
        driver,
        state,
        departedAt: onRoute[0]?.startedAt ?? null,
        freeSince:
          state === "AVAILABLE" ? (lastFinished?.finishedAt ?? null) : null,
        currentVehicle: onRoute[0]?.vehicle ?? queued[0]?.vehicle ?? null,
        stops: [
          ...onRoute.map((d) => toStop(d, true)),
          ...queued.map((d) => toStop(d, false)),
        ],
        onRouteCount: onRoute.length,
        queuedCount: queued.length,
      };
    });
  }, [drivers, deliveries, todayKey]);

  const editHasInactiveVehicle =
    Boolean(editing?.vehicle) &&
    !vehicles.some((v) => v.id === editing?.vehicle?.id);

  return (
    <>
      <main className="flex flex-col lg:flex-row gap-6 h-full relative">
        <div className="w-full lg:w-5/12 bg-white rounded-xl p-5 shadow-sm border border-gray-100 flex-shrink-0 h-fit">
          <div className="flex justify-between items-center gap-2 mb-4">
            <h2 className="text-lg font-bold text-gray-900">
              {formMode === "DELIVERY" ? "Nova Entrega" : "Nova Tarefa"}
            </h2>
            {isOffline && (
              <span className="flex items-center gap-1 text-[10px] font-bold text-red-600 bg-red-50 px-2 py-1 rounded-full">
                <WifiOff size={12} /> OFFLINE
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 bg-gray-100 p-1 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => setFormMode("DELIVERY")}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs font-bold transition-all ${
                formMode === "DELIVERY"
                  ? "bg-white text-[#1A4B9F] shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <Package size={14} /> Entrega
            </button>
            <button
              type="button"
              onClick={() => setFormMode("TASK")}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-xs font-bold transition-all ${
                formMode === "TASK"
                  ? "bg-white text-[#1A4B9F] shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              <ClipboardList size={14} /> Tarefa
            </button>
          </div>

          {formMode === "DELIVERY" ? (
            <>
              <div className="mb-5">
                <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
                  1. CLIENTE
                </label>
                <CustomerSearchSelect
                  customers={customers}
                  value={selectedCustomerId}
                  onChange={setSelectedCustomerId}
                  placeholder="Pesquisar cliente por nome ou bairro..."
                  onCreateWithName={(name) => openNewCustomerModal(name)}
                  onEditCustomer={openEditCustomerModal}
                  rightAction={
                    <button
                      type="button"
                      onClick={() => openNewCustomerModal()}
                      className="bg-[#1A4B9F] text-white px-3 sm:px-4 hover:bg-blue-800 flex items-center justify-center gap-1 text-[10px] sm:text-xs font-semibold transition-colors flex-shrink-0"
                    >
                      <UserPlus size={14} className="sm:w-4 sm:h-4" />
                      <span className="hidden sm:inline">Novo</span>
                    </button>
                  }
                />
              </div>

              <div className="mb-5">
                <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
                  2. ORIGEM DO PEDIDO
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOrigin("STORE")}
                    className={`flex flex-col items-center text-center gap-1 p-3 border-2 rounded-lg transition-all ${
                      origin === "STORE"
                        ? "bg-teal-50 border-teal-600 text-teal-900"
                        : "bg-white border-gray-300 text-gray-500 hover:bg-gray-50"
                    }`}
                  >
                    <Store
                      size={20}
                      className={
                        origin === "STORE" ? "text-teal-600" : "text-gray-400"
                      }
                    />
                    <span className="text-xs font-extrabold">LOJA</span>
                    <span className="text-[10px] leading-tight">
                      Compra feita presencialmente
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrigin("DELIVERY")}
                    className={`flex flex-col items-center text-center gap-1 p-3 border-2 rounded-lg transition-all ${
                      origin === "DELIVERY"
                        ? "bg-purple-50 border-purple-600 text-purple-900"
                        : "bg-white border-gray-300 text-gray-500 hover:bg-gray-50"
                    }`}
                  >
                    <Truck
                      size={20}
                      className={
                        origin === "DELIVERY"
                          ? "text-purple-600"
                          : "text-gray-400"
                      }
                    />
                    <span className="text-xs font-extrabold">DELIVERY</span>
                    <span className="text-[10px] leading-tight">
                      Pedido pelo WhatsApp / telefone
                    </span>
                  </button>
                </div>
              </div>

              <div className="mb-5">
                <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
                  3. VOLUMES / CAIXAS
                </label>
                <div className="flex items-center gap-3">
                  <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden focus-within:border-[#1A4B9F] focus-within:ring-1 focus-within:ring-[#1A4B9F]">
                    <button
                      type="button"
                      onClick={() => setVolume(Math.max(1, volume - 1))}
                      className="p-3 bg-gray-50 hover:bg-gray-100 border-r border-gray-300"
                    >
                      <Minus size={16} />
                    </button>
                    <input
                      type="number"
                      min="1"
                      value={volume === 0 ? "" : volume}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "") {
                          setVolume(0);
                          return;
                        }
                        const num = parseInt(val, 10);
                        if (!isNaN(num)) setVolume(Math.max(1, num));
                      }}
                      onBlur={() => {
                        if (!volume || volume < 1) setVolume(1);
                      }}
                      className="w-16 text-center font-semibold text-base text-gray-800 outline-none bg-transparent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      onClick={() => setVolume(volume + 1)}
                      className="p-3 bg-gray-50 hover:bg-gray-100 border-l border-gray-300"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                  <div className="p-3 border border-gray-300 rounded-lg text-gray-500">
                    <Package size={20} />
                  </div>
                </div>
              </div>

              <div className="mb-5">
                <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
                  4. PAGAMENTO
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectPaid(true)}
                    className={`flex flex-col items-center text-center gap-1 p-3 border-2 rounded-lg transition-all ${
                      isPaid
                        ? "bg-green-50 border-green-500 text-green-800"
                        : "bg-white border-gray-300 text-gray-500 hover:bg-gray-50"
                    }`}
                  >
                    <CheckCircle2
                      size={22}
                      className={isPaid ? "text-green-600" : "text-gray-400"}
                    />
                    <span className="text-xs font-extrabold">JÁ FOI PAGO</span>
                    <span className="text-[10px] leading-tight">
                      Motorista não cobra nada do cliente
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPaid(false)}
                    className={`flex flex-col items-center text-center gap-1 p-3 border-2 rounded-lg transition-all ${
                      !isPaid
                        ? "bg-[#FFF3E0] border-[#E65100] text-[#9A3412]"
                        : "bg-white border-gray-300 text-gray-500 hover:bg-gray-50"
                    }`}
                  >
                    <Banknote
                      size={22}
                      className={!isPaid ? "text-[#E65100]" : "text-gray-400"}
                    />
                    <span className="text-xs font-extrabold">
                      RECEBER NA ENTREGA
                    </span>
                    <span className="text-[10px] leading-tight">
                      Motorista cobra no destino
                    </span>
                  </button>
                </div>

                <div className="mt-4">
                  <label
                    className={`block text-xs font-bold mb-1.5 ${
                      isPaid
                        ? "text-green-700"
                        : showAmountError
                          ? "text-[#E53E3E]"
                          : "text-[#E65100]"
                    }`}
                  >
                    {isPaid
                      ? "Valor da entrega (R$) — já pago"
                      : "Valor a cobrar do cliente (R$) *"}
                  </label>
                  <div
                    className={`flex items-center border-2 rounded-lg overflow-hidden ${
                      isPaid
                        ? "border-green-300 bg-green-50/50"
                        : showAmountError
                          ? "border-[#E53E3E] bg-red-50"
                          : "border-[#E65100] bg-[#FFF3E0]/60"
                    }`}
                  >
                    <span className="pl-3 text-sm font-semibold text-gray-600">
                      R$
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      onBlur={() => setAmountTouched(true)}
                      className="flex-1 min-w-0 p-3 text-right outline-none bg-transparent text-base text-gray-800 font-bold"
                    />
                  </div>
                  {showAmountError && (
                    <p className="mt-1.5 text-[11px] font-semibold text-[#E53E3E]">
                      Obrigatório: o motorista precisa saber quanto cobrar,
                      inclusive no Pix.
                    </p>
                  )}
                </div>

                <label className="block text-[11px] font-semibold text-gray-500 mt-4 mb-2 uppercase tracking-wide">
                  {isPaid
                    ? "Forma usada no pagamento"
                    : "Forma de cobrança na entrega"}
                </label>
                <div className="flex gap-2">
                  {["Dinheiro", "Cartão", "Pix"].map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => {
                        setPayment(method);
                        if (method !== "Dinheiro") setChangeFor("");
                      }}
                      className={`flex-1 py-3 border rounded-lg text-xs font-semibold transition-all ${
                        payment === method
                          ? "bg-[#1A4B9F] border-[#1A4B9F] text-white"
                          : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>

                {showChangeField && (
                  <div className="mt-4 flex items-center justify-between border border-gray-300 rounded-lg overflow-hidden">
                    <span className="pl-3 text-sm font-medium text-gray-600">
                      Troco para R$
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={changeFor}
                      onChange={(e) => setChangeFor(e.target.value)}
                      className="p-3 text-right outline-none text-base sm:text-sm text-gray-800 font-semibold w-1/2"
                    />
                  </div>
                )}

                <div
                  className={`mt-4 rounded-lg px-3 py-2.5 text-xs font-bold ${
                    isPaid
                      ? "bg-green-50 text-green-800 border border-green-200"
                      : "bg-[#FFF3E0] text-[#9A3412] border border-[#FFE0B2]"
                  }`}
                >
                  {isPaid
                    ? `PAGO${parsedAmount !== null ? ` — ${formatBRL(parsedAmount)}` : ""} · ${payment} · motorista NÃO cobra`
                    : `Motorista COBRA ${parsedAmount !== null && parsedAmount > 0 ? formatBRL(parsedAmount) : "(informe o valor)"} no ${payment}`}
                </div>
              </div>

              <div className="mb-6">
                <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide flex items-center gap-1">
                  <FileText size={12} /> 5. OBSERVAÇÃO / DESCRIÇÃO
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Entregar pelos fundos, Cuidado frágil..."
                  className="w-full border border-gray-300 rounded-lg p-3 text-base sm:text-sm outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] resize-none h-20"
                />
              </div>

              <button
                onClick={handleRegistrarPedido}
                disabled={loading}
                className="w-full bg-[#E53E3E] text-white font-bold text-sm py-4 rounded-lg shadow-sm hover:bg-red-700 active:bg-red-800 transition-colors disabled:opacity-50"
              >
                {loading ? "Registrando..." : "Registrar Pedido"}
              </button>
            </>
          ) : (
            <form onSubmit={handleCreateTask} className="space-y-4">
              <button
                type="button"
                onClick={() => setTaskPriority((v) => !v)}
                className={`w-full flex items-center gap-3 text-left p-3 rounded-lg border-2 transition-colors ${
                  taskPriority
                    ? "bg-red-50 border-[#E53E3E]"
                    : "bg-white border-gray-200 hover:bg-gray-50"
                }`}
              >
                <AlertTriangle
                  size={20}
                  className={taskPriority ? "text-[#E53E3E]" : "text-gray-400"}
                />
                <span className="flex-1">
                  <span
                    className={`block text-xs font-extrabold ${
                      taskPriority ? "text-[#E53E3E]" : "text-gray-600"
                    }`}
                  >
                    {taskPriority
                      ? "TAREFA COM PRIORIDADE"
                      : "Marcar como prioridade?"}
                  </span>
                  <span className="block text-[11px] text-gray-500 leading-snug">
                    {taskPriority
                      ? "Aparecerá no topo das listas do caixa e do motorista."
                      : "Toque se esta tarefa precisa ser feita antes das outras."}
                  </span>
                </span>
                <span
                  className={`w-9 h-5 rounded-full flex items-center px-0.5 transition-colors shrink-0 ${
                    taskPriority
                      ? "bg-[#E53E3E] justify-end"
                      : "bg-gray-300 justify-start"
                  }`}
                >
                  <span className="w-4 h-4 bg-white rounded-full shadow" />
                </span>
              </button>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
                  1. O QUE PRECISA SER FEITO *
                </label>
                <input
                  required
                  type="text"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Ex: Buscar galão de água, puxar mercadoria..."
                  className="w-full border border-gray-300 rounded-lg p-3 text-base sm:text-sm outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F]"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {TASK_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTaskTitle(preset)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                        taskTitle === preset
                          ? "bg-blue-50 border-[#1A4B9F] text-[#1A4B9F]"
                          : "bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
                  2. LOCAL / DESTINO (OPCIONAL)
                </label>
                <input
                  type="text"
                  value={taskLocation}
                  onChange={(e) => setTaskLocation(e.target.value)}
                  placeholder="Ex: Distribuidora de água, Posto Centro..."
                  className="w-full border border-gray-300 rounded-lg p-3 text-base sm:text-sm outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
                    3. MOTORISTA (OPCIONAL)
                  </label>
                  <select
                    value={taskDriverId}
                    onChange={(e) => setTaskDriverId(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-3 bg-white text-base sm:text-sm outline-none focus:border-[#1A4B9F]"
                  >
                    <option value="">Definir depois</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
                    4. VEÍCULO (OPCIONAL)
                  </label>
                  <select
                    value={taskVehicleId}
                    onChange={(e) => setTaskVehicleId(e.target.value)}
                    className="w-full border border-gray-300 rounded-lg p-3 bg-white text-base sm:text-sm outline-none focus:border-[#1A4B9F]"
                  >
                    <option value="">Sem veículo</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {formatVehicleOption(v)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide flex items-center gap-1">
                  <FileText size={12} /> 5. DETALHES (OPCIONAL)
                </label>
                <textarea
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  placeholder="Ex: Trazer 5 galões cheios e levar os vazios..."
                  className="w-full border border-gray-300 rounded-lg p-3 text-base sm:text-sm outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] resize-none h-24"
                />
              </div>

              <button
                type="submit"
                disabled={loadingTask}
                className="w-full bg-[#1A4B9F] text-white font-bold text-sm py-4 rounded-lg shadow-sm hover:bg-blue-800 active:bg-blue-900 transition-colors disabled:opacity-50"
              >
                {loadingTask ? "Registrando..." : "Registrar Tarefa"}
              </button>
            </form>
          )}
        </div>

        <div className="w-full lg:w-7/12 bg-white rounded-xl p-5 shadow-sm border border-gray-100 flex flex-col min-h-[60vh] lg:h-[80vh]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pl-1">
            <h2 className="text-lg font-bold text-gray-900">Despacho do Dia</h2>
            {activeTab !== "TASKS" && (
              <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setOriginFilter("ALL")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    originFilter === "ALL"
                      ? "bg-white text-gray-800 shadow-sm"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  Todos ({countAllOrigins})
                </button>
                <button
                  type="button"
                  onClick={() => setOriginFilter("STORE")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    originFilter === "STORE"
                      ? "bg-teal-600 text-white shadow-sm"
                      : "text-teal-700 hover:bg-teal-50"
                  }`}
                >
                  <Store size={11} /> Loja ({countStoreOrigin})
                </button>
                <button
                  type="button"
                  onClick={() => setOriginFilter("DELIVERY")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    originFilter === "DELIVERY"
                      ? "bg-purple-600 text-white shadow-sm"
                      : "text-purple-700 hover:bg-purple-50"
                  }`}
                >
                  <Truck size={11} /> Delivery ({countDeliveryOrigin})
                </button>
              </div>
            )}
          </div>

          <div className="mb-4">
            <p className="text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide">
              Motoristas
            </p>
            {driverStatuses.length === 0 ? (
              <p className="text-xs text-gray-400 italic">
                Nenhum motorista cadastrado.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1 items-start">
                {driverStatuses.map(
                  ({
                    driver,
                    state,
                    departedAt,
                    freeSince,
                    currentVehicle,
                    stops,
                    queuedCount,
                  }) => {
                    const badge =
                      state === "ON_ROUTE"
                        ? { label: "Em rota", cls: "bg-[#1A4B9F] text-white" }
                        : state === "ASSIGNED"
                          ? {
                              label:
                                queuedCount > 1
                                  ? `${queuedCount} entregas`
                                  : "Atribuída",
                              cls: "bg-[#FFF3E0] text-[#E65100] border border-[#FFE0B2]",
                            }
                          : {
                              label: "Disponível",
                              cls: "bg-green-50 text-green-700 border border-green-200",
                            };
                    const expanded = expandedDrivers.has(driver.id);

                    return (
                      <div
                        key={driver.id}
                        className="border border-gray-200 rounded-lg p-3 bg-gray-50/60"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-sm font-bold text-gray-800 truncate">
                            <Truck
                              size={14}
                              className="text-gray-500 flex-shrink-0"
                            />{" "}
                            {driver.name.split(" ")[0]}
                          </span>
                          <span
                            className={`font-medium px-2 py-0.5 rounded-full text-[10px] whitespace-nowrap ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        {currentVehicle && (
                          <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                            <Car size={10} />{" "}
                            {formatVehicleOption(currentVehicle)}
                          </p>
                        )}

                        <p className="text-[11px] text-gray-600 mt-2">
                          {state === "ON_ROUTE" && departedAt && (
                            <>
                              <span className="font-bold text-[#E53E3E]">
                                Fora há {formatElapsed(departedAt, now)}
                              </span>
                              <br />
                              Saiu às {formatClock(departedAt)}{" "}
                              {queuedCount > 0 &&
                                ` · +${queuedCount} aguardando`}
                            </>
                          )}
                          {state === "ASSIGNED" &&
                            "Ainda não saiu para entregar"}
                          {state === "AVAILABLE" &&
                            (freeSince
                              ? `Livre desde ${formatClock(freeSince)} · há ${formatElapsed(freeSince, now)}`
                              : "Sem entregas hoje")}
                        </p>

                        {stops.length > 0 && (
                          <div className="mt-1.5">
                            {!expanded ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDrivers((prev) =>
                                    new Set(prev).add(driver.id),
                                  )
                                }
                                className="w-full text-left text-[11px] text-gray-500 flex items-start gap-1 hover:text-[#1A4B9F]"
                                title="Ver paradas"
                              >
                                <MapPin
                                  size={11}
                                  className="mt-0.5 flex-shrink-0 text-[#E53E3E]"
                                />
                                <span className="truncate">
                                  {summarizeStops(stops)}
                                </span>
                                {stops.length > 1 && (
                                  <span className="ml-auto flex-shrink-0 font-semibold text-[#1A4B9F]">
                                    ver {stops.length}
                                  </span>
                                )}
                              </button>
                            ) : (
                              <div>
                                <ul className="space-y-1">
                                  {stops.map((stop) => (
                                    <li
                                      key={stop.id}
                                      className="flex items-start gap-1.5 text-[11px] text-gray-600"
                                    >
                                      <span
                                        className={`mt-1 w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                          stop.left
                                            ? "bg-[#1A4B9F]"
                                            : "bg-[#E65100]"
                                        }`}
                                      />
                                      <span className="flex-1">
                                        {stop.address}
                                        {!isSameDay(stop.createdAt, now) && (
                                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold text-[9px] whitespace-nowrap">
                                            {formatShortDate(stop.createdAt)}
                                          </span>
                                        )}
                                      </span>
                                      <span className="text-[10px] text-gray-400 whitespace-nowrap">
                                        {stop.left ? "em rota" : "não saiu"}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedDrivers((prev) => {
                                      const next = new Set(prev);
                                      next.delete(driver.id);
                                      return next;
                                    })
                                  }
                                  className="mt-1.5 text-[10px] font-semibold text-[#1A4B9F] hover:underline"
                                >
                                  recolher
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  },
                )}
              </div>
            )}
          </div>

          <div className="flex gap-1 sm:gap-2 mb-4 border-b border-gray-200 overflow-x-auto">
            <button
              onClick={() => setActiveTab("PENDING")}
              className={`flex-1 min-w-fit px-2 pb-3 text-xs font-semibold border-b-2 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activeTab === "PENDING"
                  ? "border-[#1A4B9F] text-[#1A4B9F]"
                  : "border-transparent text-gray-400 hover:text-gray-600"
              }`}
            >
              <span>Pendentes ({countPending})</span>
              {countPostponed > 0 && (
                <span className="text-[10px] font-bold bg-orange-100 text-orange-800 px-1.5 py-0.5 rounded-full">
                  {countPostponed} adiada{countPostponed > 1 ? "s" : ""}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("IN_TRANSIT")}
              className={`flex-1 min-w-fit px-2 pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeTab === "IN_TRANSIT"
                  ? "border-[#1A4B9F] text-[#1A4B9F]"
                  : "border-transparent text-gray-400 hover:text-gray-600"
              }`}
            >
              Em Rota ({countTransit})
            </button>
            <button
              onClick={() => setActiveTab("TASKS")}
              className={`flex-1 min-w-fit px-2 pb-3 text-xs font-semibold border-b-2 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activeTab === "TASKS"
                  ? "border-[#1A4B9F] text-[#1A4B9F]"
                  : "border-transparent text-gray-400 hover:text-gray-600"
              }`}
            >
              <ClipboardList size={13} />
              <span>Tarefas ({countOpenTasks})</span>
              {countPriorityTasks > 0 && (
                <span className="text-[10px] font-bold bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full">
                  {countPriorityTasks} prioridade
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab("CANCELED")}
              className={`flex-1 min-w-fit px-2 pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeTab === "CANCELED"
                  ? "border-[#E53E3E] text-[#E53E3E]"
                  : "border-transparent text-gray-400 hover:text-gray-600"
              }`}
            >
              Canceladas ({countCanceled})
            </button>
          </div>

          {activeTab === "IN_TRANSIT" && previousDayInTabCount > 0 && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-900">
              <CalendarClock size={16} className="shrink-0 text-amber-700" />
              <span>
                {yesterdayInTabCount === previousDayInTabCount
                  ? `Atenção: ${yesterdayInTabCount} entrega${yesterdayInTabCount > 1 ? "s" : ""} em rota de ONTEM`
                  : `Atenção: ${previousDayInTabCount} entrega${previousDayInTabCount > 1 ? "s" : ""} em rota de dias anteriores`}
              </span>
            </div>
          )}

          {activeTab === "TASKS" ? (
            <div className="flex-1 overflow-y-auto pr-1 space-y-3">
              {visibleTasks.length === 0 ? (
                <div className="text-center py-10 space-y-3">
                  <p className="text-gray-400 text-sm">
                    Nenhuma tarefa registrada hoje.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFormMode("TASK")}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1A4B9F] bg-blue-50 hover:bg-blue-100 px-3.5 py-2 rounded-lg transition-colors"
                  >
                    <Plus size={14} /> Cadastrar nova tarefa
                  </button>
                </div>
              ) : (
                visibleTasks.map((task) => {
                  const isClosed =
                    task.status === "COMPLETED" || task.status === "CANCELED";
                  const isPriority = Boolean(task.priority);
                  const statusBadge =
                    task.status === "IN_PROGRESS"
                      ? {
                          label: "Em andamento",
                          cls: "bg-[#1A4B9F] text-white",
                        }
                      : task.status === "COMPLETED"
                        ? {
                            label: `Concluída às ${formatClock(task.finishedAt)}`,
                            cls: "bg-emerald-50 text-emerald-700 border border-emerald-200",
                          }
                        : task.status === "CANCELED"
                          ? {
                              label: "Cancelada",
                              cls: "bg-red-50 text-red-700 border border-red-200",
                            }
                          : {
                              label: task.driver
                                ? "Aguardando"
                                : "Sem motorista",
                              cls: "bg-[#FFF3E0] text-[#E65100] border border-[#FFE0B2]",
                            };

                  return (
                    <div
                      key={task.id}
                      className={`rounded-xl p-4 shadow-sm border ${
                        isClosed
                          ? "bg-gray-50/70 border-gray-200"
                          : isPriority
                            ? "bg-red-50/40 border-2 border-[#E53E3E]"
                            : "bg-white border-gray-200"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {isPriority && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#E53E3E] text-white tracking-wide">
                                <AlertTriangle size={10} /> PRIORIDADE
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-[#1A4B9F] border border-indigo-200">
                              <ClipboardList size={10} /> Tarefa
                            </span>
                            <span
                              className={`font-semibold px-2 py-0.5 rounded-full text-[10px] ${statusBadge.cls}`}
                            >
                              {statusBadge.label}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-gray-900 mt-2">
                            {task.title}
                          </h3>
                          {task.location && (
                            <p className="text-xs text-gray-600 flex items-center gap-1 mt-1">
                              <MapPin
                                size={12}
                                className="text-[#E53E3E] shrink-0"
                              />
                              <span>{task.location}</span>
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-gray-400 text-[10px]">
                            # {task.id.substring(0, 5)}
                          </p>
                          <p className="text-gray-800 font-bold text-xs flex items-center justify-end gap-1 mt-0.5">
                            <Clock size={12} className="text-[#1A4B9F]" />{" "}
                            {formatOrderTime(task.createdAt, now)}
                          </p>
                        </div>
                      </div>

                      {task.description && (
                        <div className="bg-gray-50 border border-gray-100 p-2 rounded my-2.5">
                          <p className="text-xs text-gray-600">
                            <span className="font-bold">Detalhes:</span>{" "}
                            {task.description}
                          </p>
                        </div>
                      )}

                      <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                        {task.driver && (
                          <span className="text-white font-medium bg-[#E65100] px-2 py-1 rounded-full text-[10px]">
                            Mot. {task.driver.name.split(" ")[0]}
                          </span>
                        )}
                        {task.vehicle && (
                          <span className="inline-flex items-center gap-1 font-bold bg-slate-100 text-slate-700 border border-slate-200 px-2 py-1 rounded-full text-[10px]">
                            <Car size={11} />{" "}
                            {formatVehicleOption(task.vehicle)}
                          </span>
                        )}
                        {task.startedAt && task.status === "IN_PROGRESS" && (
                          <span className="text-[10px] font-semibold text-[#1A4B9F] bg-blue-50 px-2 py-1 rounded-full">
                            Iniciada às {formatClock(task.startedAt)}
                          </span>
                        )}
                      </div>

                      {!isClosed && (
                        <div className="mt-3 pt-3 border-t border-gray-100 flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openEditTask(task)}
                            className="flex items-center gap-1 text-[11px] font-semibold text-[#1A4B9F] bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-md transition-colors"
                          >
                            <Pencil size={12} /> Editar
                          </button>

                          <select
                            value={task.driver?.id ?? ""}
                            onChange={(e) =>
                              handleAssignTaskDriver(task, e.target.value)
                            }
                            className="text-[11px] font-semibold text-gray-700 border border-gray-300 rounded-md px-2 py-1.5 bg-white outline-none focus:border-[#1A4B9F]"
                          >
                            <option value="">Sem motorista</option>
                            {drivers.map((driver) => (
                              <option key={driver.id} value={driver.id}>
                                Mot.: {driver.name.split(" ")[0]}
                              </option>
                            ))}
                          </select>

                          <select
                            value={task.vehicle?.id ?? ""}
                            onChange={(e) =>
                              handleAssignTaskVehicle(task, e.target.value)
                            }
                            className="text-[11px] font-semibold text-gray-700 border border-gray-300 rounded-md px-2 py-1.5 bg-white outline-none focus:border-[#1A4B9F]"
                          >
                            <option value="">Sem veículo</option>
                            {vehicles.map((v) => (
                              <option key={v.id} value={v.id}>
                                {formatVehicleOption(v)}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => handleFinishTaskFromCashier(task)}
                            className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 rounded-md transition-colors"
                          >
                            <CheckCircle2 size={12} /> Concluir
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCancelTask(task)}
                            className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-[#E53E3E] bg-red-50 hover:bg-red-100 px-2.5 py-1.5 rounded-md transition-colors"
                          >
                            <Ban size={12} /> Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto pr-1 space-y-3">
              {filteredDeliveries.length === 0 ? (
                <p className="text-center text-gray-400 text-sm mt-10">
                  Nenhuma entrega nesta aba.
                </p>
              ) : (
                filteredDeliveries.map((delivery) => {
                  const dayInfo = getDeliveryDayInfo(delivery.createdAt, now);
                  const deliveryOrigin = getOrderOrigin(delivery.origin);
                  const postponeAttempts = [...(delivery.attempts ?? [])]
                    .filter((a) => a.action === "POSTPONED")
                    .sort(
                      (a, b) =>
                        new Date(b.createdAt).getTime() -
                        new Date(a.createdAt).getTime(),
                    );
                  const lastPostpone = postponeAttempts[0] ?? null;
                  const lastAttemptDriver =
                    lastPostpone?.driver ??
                    [...(delivery.attempts ?? [])]
                      .filter((a) => a.driver)
                      .sort(
                        (a, b) =>
                          new Date(b.createdAt).getTime() -
                          new Date(a.createdAt).getTime(),
                      )[0]?.driver ??
                    null;
                  const isPostponed = delivery.status === "POSTPONED";
                  const wasPostponedBefore = postponeAttempts.length > 0;
                  const isTemp = delivery.id.startsWith("temp-");
                  const draftVehicleId =
                    selectedVehiclesByDelivery[delivery.id] ?? "";
                  const needsAssignment =
                    activeTab === "PENDING" &&
                    (!delivery.driver || isPostponed);
                  const cardHasInactiveVehicle =
                    Boolean(delivery.vehicle) &&
                    !vehicles.some((v) => v.id === delivery.vehicle?.id);

                  let tagColorClass = "";
                  let tagText = "";
                  if (delivery.status === "CANCELED") {
                    tagColorClass =
                      "bg-red-50 text-red-700 border border-red-200";
                    tagText = "Cancelada";
                  } else if (isPostponed) {
                    tagColorClass =
                      "bg-orange-100 text-orange-800 border border-orange-300";
                    tagText =
                      postponeAttempts.length > 1
                        ? `Adiada (${postponeAttempts.length}ª tentativa)`
                        : "Adiada";
                  } else if (delivery.status === "DELIVERED") {
                    tagColorClass = "bg-[#008A2E] text-white";
                    tagText = `Entregue às ${new Date(
                      delivery.finishedAt!,
                    ).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`;
                  } else if (
                    delivery.status === "IN_TRANSIT" &&
                    delivery.startedAt
                  ) {
                    tagColorClass = "bg-[#1A4B9F] text-white";
                    tagText = "Em rota";
                  } else if (delivery.status === "IN_TRANSIT") {
                    tagColorClass =
                      "bg-[#FFF3E0] text-[#E65100] border border-[#FFE0B2]";
                    tagText = "Aguardando saída";
                  }

                  return (
                    <div
                      key={delivery.id}
                      className={`rounded-xl p-4 shadow-sm border ${
                        isPostponed
                          ? "bg-orange-50/40 border-orange-300"
                          : dayInfo.isPreviousDay &&
                              delivery.status !== "CANCELED"
                            ? "bg-amber-50/40 border-2 border-amber-400"
                            : "bg-white border-gray-200"
                      }`}
                    >
                      {dayInfo.isPreviousDay &&
                        dayInfo.bannerLabel &&
                        delivery.status !== "CANCELED" && (
                          <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-xs font-extrabold text-amber-900">
                            <CalendarClock
                              size={14}
                              className="shrink-0 text-amber-800"
                            />
                            <span>{dayInfo.bannerLabel}</span>
                          </div>
                        )}

                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-[#1A4B9F] font-bold text-sm uppercase">
                              {delivery.customer.name}
                            </h3>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                deliveryOrigin === "DELIVERY"
                                  ? "bg-purple-50 text-purple-700 border-purple-200"
                                  : "bg-teal-50 text-teal-700 border-teal-200"
                              }`}
                            >
                              {deliveryOrigin === "DELIVERY" ? (
                                <>
                                  <Truck size={10} /> Delivery
                                </>
                              ) : (
                                <>
                                  <Store size={10} /> Loja
                                </>
                              )}
                            </span>
                            {!isPostponed && wasPostponedBefore && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-50 text-orange-800 border border-orange-200">
                                <AlertTriangle size={10} /> Reentrega
                              </span>
                            )}
                          </div>
                          <p className="text-gray-800 text-xs mt-1">
                            {formatStreet(delivery.customer)}
                            {delivery.customer.neighborhood
                              ? `${formatStreet(delivery.customer) ? " — " : ""}${delivery.customer.neighborhood}`
                              : ""}
                            {delivery.customer.isRural && (
                              <span className="ml-1.5 inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">
                                <Sprout size={10} /> SÍTIO
                                {delivery.customer.latitude != null
                                  ? " · localização salva"
                                  : " · sem localização"}
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-gray-400 text-[10px]">
                            {isTemp
                              ? "Salvando..."
                              : `# ${delivery.id.substring(0, 5)}`}
                          </p>
                          <p className="text-gray-800 font-bold text-xs flex items-center justify-end gap-1 mt-0.5">
                            <Clock size={12} className="text-[#E53E3E]" />{" "}
                            {formatOrderTime(delivery.createdAt, now)}
                          </p>
                        </div>
                      </div>

                      {isPostponed && lastPostpone && (
                        <div className="bg-orange-50 border border-orange-200 rounded-lg p-2.5 my-2 space-y-1">
                          <p className="text-xs text-orange-900 font-bold flex items-center gap-1.5">
                            <AlertTriangle
                              size={13}
                              className="text-orange-600 flex-shrink-0"
                            />
                            <span>
                              Entrega adiada às{" "}
                              {formatClock(lastPostpone.createdAt)}
                            </span>
                          </p>
                          {lastAttemptDriver && (
                            <p className="text-xs text-orange-900">
                              <span className="font-semibold">
                                Último motorista:
                              </span>{" "}
                              <span className="font-bold">
                                {lastAttemptDriver.name}
                              </span>
                            </p>
                          )}
                          <p className="text-xs text-orange-800">
                            <span className="font-semibold">Motivo:</span>{" "}
                            {lastPostpone.reason}
                          </p>
                        </div>
                      )}

                      {delivery.status === "CANCELED" && (
                        <div className="bg-red-50 border border-red-100 rounded-lg p-2.5 my-2 space-y-0.5">
                          <p className="text-xs text-red-700 font-semibold">
                            Motivo: {delivery.cancelReason || "Não informado"}
                          </p>
                          {(delivery.canceledBy || delivery.canceledAt) && (
                            <p className="text-[11px] text-red-600/90">
                              {delivery.canceledBy
                                ? `Cancelado por ${delivery.canceledBy.name}`
                                : "Cancelado"}
                              {delivery.canceledAt
                                ? ` às ${formatClock(delivery.canceledAt)}`
                                : ""}
                            </p>
                          )}
                        </div>
                      )}
                      {delivery.description && (
                        <div className="bg-gray-50 border border-gray-100 p-2 rounded my-2">
                          <p className="text-xs text-gray-600 font-medium">
                            <span className="font-bold">Obs:</span>{" "}
                            {delivery.description}
                          </p>
                        </div>
                      )}
                      <div className="flex items-center gap-2 mt-3 flex-wrap">
                        <span className="text-[#1A4B9F] font-medium bg-blue-50 px-2 py-1 rounded text-[10px] flex items-center gap-1">
                          <Package size={12} /> {delivery.boxCount} vol.
                        </span>
                        <PaymentChips delivery={delivery} />
                        {delivery.driver && (
                          <span className="text-white font-medium bg-[#E65100] px-2 py-1 rounded-full text-[10px]">
                            Mot. {delivery.driver.name.split(" ")[0]}
                          </span>
                        )}
                        {!delivery.driver &&
                          wasPostponedBefore &&
                          lastAttemptDriver && (
                            <span className="font-semibold bg-orange-100 text-orange-900 border border-orange-300 px-2 py-1 rounded-full text-[10px]">
                              Último mot.:{" "}
                              {lastAttemptDriver.name.split(" ")[0]}
                            </span>
                          )}
                        {delivery.vehicle && (
                          <span className="inline-flex items-center gap-1 font-bold bg-slate-100 text-slate-700 border border-slate-200 px-2 py-1 rounded-full text-[10px]">
                            <Car size={11} />{" "}
                            {formatVehicleOption(delivery.vehicle)}
                          </span>
                        )}
                        {tagText && (
                          <span
                            className={`font-medium px-2 py-1 rounded-full text-[10px] ${tagColorClass}`}
                          >
                            {tagText}
                          </span>
                        )}
                        {dayInfo.isPreviousDay && dayInfo.badgeLabel && (
                          <span className="font-extrabold bg-amber-700 text-white px-2 py-1 rounded-full text-[10px] tracking-wide">
                            {dayInfo.badgeLabel}
                          </span>
                        )}
                      </div>

                      {needsAssignment && (
                        <div className="mt-4 space-y-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                          <div>
                            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 mb-1.5">
                              <Car size={13} className="text-slate-600" />
                              <span>
                                {isPostponed
                                  ? "Selecione o veículo novamente para reatribuir *"
                                  : "Selecione o veículo da entrega *"}
                              </span>
                            </label>
                            {vehicles.length === 0 ? (
                              <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-md px-2.5 py-2">
                                Nenhum veículo ativo cadastrado. Cadastre no
                                painel Admin.
                              </p>
                            ) : (
                              <select
                                disabled={isTemp}
                                value={draftVehicleId}
                                onChange={(e) =>
                                  handleSelectDraftVehicle(
                                    delivery.id,
                                    e.target.value,
                                  )
                                }
                                className={`w-full text-xs font-semibold rounded-md px-2.5 py-2 bg-white border outline-none transition-colors disabled:opacity-50 ${
                                  draftVehicleId
                                    ? "border-slate-400 text-gray-800 focus:border-[#1A4B9F]"
                                    : "border-amber-400 text-gray-700 focus:border-[#1A4B9F]"
                                }`}
                              >
                                <option value="">
                                  Selecione um veículo...
                                </option>
                                {vehicles.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {formatVehicleOption(v)}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          <div className="flex gap-2 flex-wrap">
                            {drivers.map((driver) => {
                              const wasLastDriver =
                                isPostponed &&
                                lastAttemptDriver?.id === driver.id;
                              return (
                                <button
                                  key={driver.id}
                                  type="button"
                                  disabled={isTemp || vehicles.length === 0}
                                  onClick={() =>
                                    handleChangeDriver(
                                      delivery,
                                      driver.id,
                                      draftVehicleId,
                                    )
                                  }
                                  className={`flex-1 text-white text-xs font-semibold py-2 px-2 rounded transition disabled:opacity-50 ${
                                    draftVehicleId
                                      ? "bg-[#1A4B9F] hover:bg-blue-800"
                                      : "bg-[#1A4B9F]/70 hover:bg-[#1A4B9F]"
                                  }`}
                                >
                                  {isPostponed ? "Reatribuir a" : "Atribuir a"}{" "}
                                  {driver.name.split(" ")[0]}
                                  {wasLastDriver ? " (último)" : ""}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {delivery.status !== "CANCELED" && (
                        <div className="mt-3 pt-3 border-t border-gray-100 flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            disabled={isTemp}
                            onClick={() => openEdit(delivery)}
                            className="flex items-center gap-1 text-[11px] font-semibold text-[#1A4B9F] bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-md transition-colors disabled:opacity-50"
                          >
                            <Pencil size={12} /> Editar
                          </button>
                          {!needsAssignment && (
                            <>
                              <select
                                disabled={isTemp}
                                value={delivery.driver?.id ?? ""}
                                onChange={(e) =>
                                  handleChangeDriver(delivery, e.target.value)
                                }
                                title="Trocar motorista"
                                className="text-[11px] font-semibold text-gray-700 border border-gray-300 rounded-md px-2 py-1.5 bg-white outline-none focus:border-[#1A4B9F] disabled:opacity-50"
                              >
                                <option value="">Sem motorista</option>
                                {drivers.map((driver) => (
                                  <option key={driver.id} value={driver.id}>
                                    Motorista: {driver.name.split(" ")[0]}
                                  </option>
                                ))}
                              </select>
                              {delivery.driver && (
                                <select
                                  disabled={isTemp}
                                  value={delivery.vehicle?.id ?? ""}
                                  onChange={(e) =>
                                    handleChangeVehicle(
                                      delivery,
                                      e.target.value,
                                    )
                                  }
                                  title="Trocar veículo"
                                  className="text-[11px] font-semibold text-gray-700 border border-gray-300 rounded-md px-2 py-1.5 bg-white outline-none focus:border-[#1A4B9F] disabled:opacity-50"
                                >
                                  {!delivery.vehicle && (
                                    <option value="">Sem veículo</option>
                                  )}
                                  {cardHasInactiveVehicle &&
                                    delivery.vehicle && (
                                      <option
                                        value={delivery.vehicle.id}
                                        disabled
                                      >
                                        {formatVehicleOption(delivery.vehicle)}{" "}
                                        (desativado)
                                      </option>
                                    )}
                                  {vehicles.map((v) => (
                                    <option key={v.id} value={v.id}>
                                      Veículo: {formatVehicleOption(v)}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            disabled={isTemp}
                            onClick={() => openCancelModal(delivery)}
                            className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-[#E53E3E] bg-red-50 hover:bg-red-100 px-2.5 py-1.5 rounded-md transition-colors disabled:opacity-50"
                          >
                            <Ban size={12} /> Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </main>

      {editingTask && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-sm">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="bg-[#1A4B9F] text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <ClipboardList size={18} /> Editar tarefa #{" "}
                {editingTask.id.substring(0, 5)}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="text-blue-200 hover:text-white p-1"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleSaveTaskEdit}
              className="p-5 space-y-4 overflow-y-auto"
            >
              <button
                type="button"
                onClick={() =>
                  setEditTaskForm((prev) => ({
                    ...prev,
                    priority: !prev.priority,
                  }))
                }
                className={`w-full flex items-center gap-3 text-left p-3 rounded-lg border-2 transition-colors ${
                  editTaskForm.priority
                    ? "bg-red-50 border-[#E53E3E]"
                    : "bg-white border-gray-200 hover:bg-gray-50"
                }`}
              >
                <AlertTriangle
                  size={20}
                  className={
                    editTaskForm.priority ? "text-[#E53E3E]" : "text-gray-400"
                  }
                />
                <span className="flex-1">
                  <span
                    className={`block text-xs font-extrabold ${
                      editTaskForm.priority ? "text-[#E53E3E]" : "text-gray-600"
                    }`}
                  >
                    {editTaskForm.priority
                      ? "TAREFA COM PRIORIDADE"
                      : "Marcar como prioridade?"}
                  </span>
                  <span className="block text-[11px] text-gray-500 leading-snug">
                    Aparece no topo das listas do caixa e do motorista.
                  </span>
                </span>
                <span
                  className={`w-9 h-5 rounded-full flex items-center px-0.5 transition-colors shrink-0 ${
                    editTaskForm.priority
                      ? "bg-[#E53E3E] justify-end"
                      : "bg-gray-300 justify-start"
                  }`}
                >
                  <span className="w-4 h-4 bg-white rounded-full shadow" />
                </span>
              </button>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  O que fazer *
                </label>
                <input
                  required
                  type="text"
                  value={editTaskForm.title}
                  onChange={(e) =>
                    setEditTaskForm((prev) => ({
                      ...prev,
                      title: e.target.value,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] text-base sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Local / Destino (opcional)
                </label>
                <input
                  type="text"
                  value={editTaskForm.location}
                  onChange={(e) =>
                    setEditTaskForm((prev) => ({
                      ...prev,
                      location: e.target.value,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] text-base sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Motorista
                  </label>
                  <select
                    value={editTaskForm.driverId}
                    onChange={(e) =>
                      setEditTaskForm((prev) => ({
                        ...prev,
                        driverId: e.target.value,
                      }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] text-base sm:text-sm"
                  >
                    <option value="">Sem motorista</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Veículo
                  </label>
                  <select
                    value={editTaskForm.vehicleId}
                    onChange={(e) =>
                      setEditTaskForm((prev) => ({
                        ...prev,
                        vehicleId: e.target.value,
                      }))
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] text-base sm:text-sm"
                  >
                    <option value="">Sem veículo</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {formatVehicleOption(v)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Detalhes (opcional)
                </label>
                <textarea
                  value={editTaskForm.description}
                  onChange={(e) =>
                    setEditTaskForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-base sm:text-sm outline-none focus:border-[#1A4B9F] resize-none h-20"
                />
              </div>

              <button
                type="submit"
                disabled={savingTaskEdit}
                className="w-full bg-[#1A4B9F] text-white font-bold text-sm py-3.5 rounded-lg shadow-sm hover:bg-blue-800 transition-colors disabled:opacity-50"
              >
                {savingTaskEdit ? "Salvando..." : "Salvar tarefa"}
              </button>
            </form>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-sm">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="bg-[#1A4B9F] text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Pencil size={18} /> Editar entrega #{" "}
                {editing.id.substring(0, 5)}
              </h3>
              <button
                onClick={() => setEditing(null)}
                className="text-blue-200 hover:text-white p-1"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              className="p-5 space-y-4 overflow-y-auto"
            >
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Cliente
                </label>
                <CustomerSearchSelect
                  customers={customers}
                  value={editForm.customerId}
                  onChange={(customerId) =>
                    setEditForm((prev) => ({ ...prev, customerId }))
                  }
                  onEditCustomer={openEditCustomerModal}
                  placeholder="Pesquisar cliente por nome ou bairro..."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Origem do pedido
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditForm((prev) => ({ ...prev, origin: "STORE" }))
                    }
                    className={`flex items-center justify-center gap-1.5 p-2.5 border-2 rounded-lg text-xs font-extrabold transition-all ${
                      editForm.origin === "STORE"
                        ? "bg-teal-50 border-teal-600 text-teal-900"
                        : "bg-white border-gray-300 text-gray-500"
                    }`}
                  >
                    <Store size={15} /> LOJA
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEditForm((prev) => ({ ...prev, origin: "DELIVERY" }))
                    }
                    className={`flex items-center justify-center gap-1.5 p-2.5 border-2 rounded-lg text-xs font-extrabold transition-all ${
                      editForm.origin === "DELIVERY"
                        ? "bg-purple-50 border-purple-600 text-purple-900"
                        : "bg-white border-gray-300 text-gray-500"
                    }`}
                  >
                    <Truck size={15} /> DELIVERY
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Volumes / caixas
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={editForm.boxCount}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        boxCount: parseInt(e.target.value, 10) || 1,
                      })
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Motorista
                  </label>
                  <select
                    value={editForm.driverId}
                    onChange={(e) => {
                      const nextDriverId = e.target.value;
                      setEditForm((prev) => ({
                        ...prev,
                        driverId: nextDriverId,
                        vehicleId: nextDriverId ? prev.vehicleId : "",
                      }));
                    }}
                    className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] text-base sm:text-sm"
                  >
                    <option value="">Sem motorista</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  {editForm.driverId
                    ? "Veículo *"
                    : "Veículo (selecione um motorista primeiro)"}
                </label>
                <select
                  required={Boolean(editForm.driverId)}
                  disabled={!editForm.driverId}
                  value={editForm.vehicleId}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      vehicleId: e.target.value,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] text-base sm:text-sm disabled:bg-gray-100 disabled:text-gray-400"
                >
                  <option value="">
                    {editForm.driverId
                      ? "Selecione o veículo..."
                      : "Sem veículo"}
                  </option>
                  {editHasInactiveVehicle && editing.vehicle && (
                    <option value={editing.vehicle.id} disabled>
                      {formatVehicleOption(editing.vehicle)} (desativado)
                    </option>
                  )}
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {formatVehicleOption(v)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditForm({ ...editForm, isPaid: true, changeFor: "" })
                  }
                  className={`p-2.5 border-2 rounded-lg text-xs font-extrabold ${
                    editForm.isPaid
                      ? "bg-green-50 border-green-500 text-green-800"
                      : "bg-white border-gray-300 text-gray-500"
                  }`}
                >
                  JÁ FOI PAGO
                </button>
                <button
                  type="button"
                  onClick={() => setEditForm({ ...editForm, isPaid: false })}
                  className={`p-2.5 border-2 rounded-lg text-xs font-extrabold ${
                    !editForm.isPaid
                      ? "bg-[#FFF3E0] border-[#E65100] text-[#9A3412]"
                      : "bg-white border-gray-300 text-gray-500"
                  }`}
                >
                  RECEBER NA ENTREGA
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    {editForm.isPaid
                      ? "Valor (R$) — já pago"
                      : "Valor a cobrar (R$) *"}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={editForm.amount}
                    onChange={(e) =>
                      setEditForm({ ...editForm, amount: e.target.value })
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] text-base sm:text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Forma
                  </label>
                  <select
                    value={editForm.payment}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        payment: e.target.value,
                        changeFor:
                          e.target.value === "Dinheiro"
                            ? editForm.changeFor
                            : "",
                      })
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] text-base sm:text-sm"
                  >
                    {["Dinheiro", "Cartão", "Pix"].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!editForm.isPaid && editForm.payment === "Dinheiro" && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Troco para R$
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={editForm.changeFor}
                    onChange={(e) =>
                      setEditForm({ ...editForm, changeFor: e.target.value })
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] text-base sm:text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Observação
                </label>
                <textarea
                  value={editForm.description}
                  onChange={(e) =>
                    setEditForm({ ...editForm, description: e.target.value })
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-base sm:text-sm outline-none focus:border-[#1A4B9F] resize-none h-20"
                />
              </div>

              <button
                type="submit"
                disabled={savingEdit}
                className="w-full bg-[#1A4B9F] text-white font-bold text-sm py-3.5 rounded-lg shadow-sm hover:bg-blue-800 transition-colors disabled:opacity-50"
              >
                {savingEdit ? "Salvando..." : "Salvar alterações"}
              </button>
            </form>
          </div>
        </div>
      )}

      {canceling && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-sm">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="bg-[#E53E3E] text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Ban size={18} /> Justificar cancelamento
              </h3>
              <button
                onClick={closeCancelModal}
                className="text-red-100 hover:text-white p-1"
              >
                <X size={20} />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
                <p className="text-[11px] font-semibold text-gray-500 uppercase">
                  Entrega #{canceling.id.substring(0, 5)}
                </p>
                <p className="text-sm font-bold text-gray-800 mt-0.5">
                  {canceling.customer.name}
                </p>
                <p className="text-xs text-gray-500">
                  {formatDestination(canceling.customer)}
                </p>
              </div>

              {canceling.startedAt && (
                <p className="text-xs font-semibold text-[#9A3412] bg-[#FFF3E0] border border-[#FFE0B2] rounded-lg p-2.5">
                  Esta entrega já saiu com o motorista. Ao confirmar, ela sumirá
                  do app dele.
                </p>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2">
                  Selecione o motivo do cancelamento *
                </label>
                <div className="flex flex-wrap gap-2">
                  {CANCEL_REASONS.map((preset) => {
                    const active = selectedCancelPreset === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setSelectedCancelPreset(active ? "" : preset);
                          setCancelError("");
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          active
                            ? "bg-[#E53E3E] border-[#E53E3E] text-white"
                            : "bg-white border-gray-300 text-gray-700 hover:bg-red-50 hover:border-red-300"
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  {selectedCancelPreset && selectedCancelPreset !== OTHER_REASON
                    ? "Detalhes adicionais (opcional)"
                    : "Descreva o motivo *"}
                </label>
                <textarea
                  value={cancelReason}
                  onChange={(e) => {
                    setCancelReason(e.target.value);
                    setCancelError("");
                  }}
                  maxLength={250}
                  placeholder={
                    selectedCancelPreset &&
                    selectedCancelPreset !== OTHER_REASON
                      ? "Ex: cliente ligou pedindo para cancelar..."
                      : "Explique o que aconteceu (mínimo 5 caracteres)..."
                  }
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-base sm:text-sm outline-none focus:border-[#E53E3E] focus:ring-1 focus:ring-[#E53E3E] resize-none h-24"
                />
                <div className="flex justify-between items-center mt-1">
                  <span className="text-[11px] text-gray-400">
                    Essa justificativa fica registrada para o administrador.
                  </span>
                  <span className="text-[11px] text-gray-400">
                    {cancelReason.length}/250
                  </span>
                </div>
              </div>

              {cancelError && (
                <p className="text-xs font-semibold text-[#E53E3E] bg-red-50 border border-red-200 rounded-lg p-2.5">
                  {cancelError}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeCancelModal}
                  disabled={savingCancel}
                  className="flex-1 py-3 rounded-lg border border-gray-300 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCancel}
                  disabled={!canConfirmCancel}
                  className="flex-1 py-3 rounded-lg bg-[#E53E3E] text-white text-sm font-bold hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {savingCancel ? "Cancelando..." : "Confirmar cancelamento"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCustomerModal && (
        <div className="fixed inset-0 bg-black/60 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-sm">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92dvh]">
            <div className="bg-[#1A4B9F] text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                {editingCustomerId ? (
                  <Pencil size={18} />
                ) : (
                  <MapPin size={18} />
                )}
                {editingCustomerId
                  ? "Editar Cliente"
                  : "Cadastrar Novo Cliente"}
              </h3>
              <button
                type="button"
                onClick={resetCustomerModal}
                className="text-blue-200 hover:text-white p-1"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleCreateCustomer}
              className="flex flex-col flex-1 min-h-0"
            >
              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                <button
                  type="button"
                  onClick={() => setIsRural((v) => !v)}
                  className={`w-full flex items-start gap-3 text-left p-3 rounded-lg border-2 transition-colors ${
                    isRural
                      ? "bg-amber-50 border-amber-400"
                      : "bg-white border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <Sprout
                    size={20}
                    className={
                      isRural ? "text-amber-600 mt-0.5" : "text-gray-400 mt-0.5"
                    }
                  />
                  <span className="flex-1">
                    <span
                      className={`block text-xs font-extrabold ${isRural ? "text-amber-800" : "text-gray-600"}`}
                    >
                      {isRural
                        ? "É SÍTIO / ZONA RURAL"
                        : "É sítio / zona rural?"}
                    </span>
                    <span className="block text-[11px] text-gray-500 leading-snug">
                      {isRural
                        ? "Rua e número são opcionais. Na primeira entrega o motorista marca a localização no celular e nas próximas já vai direto."
                        : "Toque se o cliente mora em sítio, sem rua/número formal."}
                    </span>
                  </span>
                  <span
                    className={`mt-0.5 w-9 h-5 rounded-full flex items-center px-0.5 transition-colors shrink-0 ${
                      isRural
                        ? "bg-amber-500 justify-end"
                        : "bg-gray-300 justify-start"
                    }`}
                  >
                    <span className="w-4 h-4 bg-white rounded-full shadow" />
                  </span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Nome do Cliente / Local *
                    </label>
                    <input
                      required
                      autoFocus
                      type="text"
                      value={newCustomer.name}
                      onChange={(e) =>
                        setNewCustomer({ ...newCustomer, name: e.target.value })
                      }
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                      placeholder="Ex: Dona Maria / Mercado Central"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={newCustomer.phone}
                      onChange={(e) =>
                        setNewCustomer({
                          ...newCustomer,
                          phone: e.target.value,
                        })
                      }
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                      placeholder="(13) 99999-9999"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Cidade *
                    </label>
                    <select
                      value={selectedCity}
                      onChange={(e) => handleCityChange(e.target.value)}
                      className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                    >
                      {CIDADES_VALE.map((city) => (
                        <option key={city} value={city}>
                          {city === "Outra"
                            ? "Outra cidade..."
                            : `${city} - SP`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedCity === "Outra" && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">
                        Qual Cidade? *
                      </label>
                      <input
                        required
                        type="text"
                        value={customCity}
                        onChange={(e) => setCustomCity(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                        placeholder="Digite o nome da cidade"
                      />
                    </div>
                  )}

                  <div
                    className={selectedCity === "Outra" ? "sm:col-span-2" : ""}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-gray-600">
                        Bairro *
                      </label>
                      {selectedCity === "Registro" && (
                        <button
                          type="button"
                          onClick={() => {
                            setRawNeighborhood(
                              isManualNeighborhood ? "Centro" : "",
                            );
                            setIsManualNeighborhood(!isManualNeighborhood);
                          }}
                          className="text-[11px] font-semibold text-[#1A4B9F] hover:underline"
                        >
                          {isManualNeighborhood
                            ? "Escolher da lista"
                            : "Digitar outro bairro"}
                        </button>
                      )}
                    </div>
                    {selectedCity === "Registro" && !isManualNeighborhood ? (
                      <select
                        required
                        value={rawNeighborhood}
                        onChange={(e) => setRawNeighborhood(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                      >
                        {BAIRROS_REGISTRO.map((bairro) => (
                          <option key={bairro} value={bairro}>
                            {bairro}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        required
                        type="text"
                        value={rawNeighborhood}
                        onChange={(e) => setRawNeighborhood(e.target.value)}
                        className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                        placeholder={`Digite o bairro em ${activeCityName}`}
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 sm:gap-4">
                  <div className="col-span-2 relative">
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      {isRural
                        ? "Rua / Estrada (opcional)"
                        : "Rua / Logradouro *"}
                    </label>
                    <input
                      required={!isRural}
                      type="text"
                      value={newCustomer.street}
                      onChange={(e) => {
                        setNewCustomer({
                          ...newCustomer,
                          street: e.target.value,
                        });
                        setShowSuggestions(true);
                      }}
                      onBlur={() =>
                        setTimeout(() => setShowSuggestions(false), 200)
                      }
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                      placeholder="Digite o nome da rua..."
                    />

                    {showSuggestions && streetSuggestions.length > 0 && (
                      <ul className="absolute z-30 mt-1 max-h-44 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                        {streetSuggestions.map((item, idx) => (
                          <li
                            key={`${item.cep}-${idx}`}
                            onMouseDown={() => handleSelectSuggestion(item)}
                            className="cursor-pointer border-b border-gray-100 px-3 py-2 text-xs hover:bg-blue-50 last:border-none"
                          >
                            <p className="font-semibold text-gray-800">
                              {item.logradouro}
                            </p>
                            <p className="text-[11px] text-gray-500">
                              {item.bairro ? `${item.bairro} • ` : ""}CEP:{" "}
                              {item.cep}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      {isRural ? "Número (opc.)" : "Número *"}
                    </label>
                    <input
                      required={!isRural}
                      type="text"
                      value={newCustomer.number}
                      onChange={(e) =>
                        setNewCustomer({
                          ...newCustomer,
                          number: e.target.value,
                        })
                      }
                      className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                      placeholder="Ex: 123"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    {isRural
                      ? "Como chegar / referência (ajuda o motorista na 1ª vez)"
                      : "Ponto de Referência (opcional)"}
                  </label>
                  <input
                    type="text"
                    value={newCustomer.reference}
                    onChange={(e) =>
                      setNewCustomer({
                        ...newCustomer,
                        reference: e.target.value,
                      })
                    }
                    className="w-full border border-gray-300 rounded-lg p-2.5 outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-base sm:text-sm"
                    placeholder={
                      isRural
                        ? "Ex: Estrada do Rocio, km 3, porteira verde depois da igreja"
                        : "Ex: Próximo à praça, portão azul..."
                    }
                  />
                </div>
              </div>

              <div className="p-4 border-t border-gray-100 bg-white shrink-0 flex gap-2">
                <button
                  type="button"
                  onClick={resetCustomerModal}
                  disabled={loadingCustomer}
                  className="px-4 py-3 rounded-lg border border-gray-300 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loadingCustomer}
                  className="flex-1 bg-[#1A4B9F] text-white font-bold text-sm py-3 rounded-lg shadow-sm hover:bg-blue-800 active:bg-blue-900 transition-colors disabled:opacity-50"
                >
                  {loadingCustomer
                    ? "Salvando..."
                    : editingCustomerId
                      ? "Salvar alterações"
                      : "Salvar e Selecionar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
