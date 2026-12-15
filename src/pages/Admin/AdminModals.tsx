import type { Dispatch, FormEvent, SetStateAction } from 'react';
import {
  AlertTriangle,
  Calendar,
  Car,
  ChevronRight,
  Crosshair,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Shield,
  Sprout,
  Store,
  Trash2,
  Truck,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { PaymentChips } from '../../components/ui/PaymentBadges';
import { formatBRL } from '../../utils/money';
import { MarketBadge } from '../../components/ui/MarketBadge';
import { getRoleLabel } from '../../utils/auth';
import {
  formatDate,
  formatTime,
  getOrderOrigin,
  getProcessSummary,
  normalizeUserRole,
} from './types';
import type {
  AdminCustomer,
  AdminUser,
  AdminVehicle,
  CustomerEditForm,
  DashboardDelivery,
  DeliveryVehicle,
  HistoryFilters,
  Market,
  MarketForm,
  OrderOrigin,
  UserForm,
  VehicleForm,
} from './types';

interface AdminModalsProps {
  markets: Market[];
  activeMarkets: Market[];
  showMarketTags: boolean;

  showHistoryModal: boolean;
  closeHistoryModal: () => void;
  filters: HistoryFilters;
  updateFilter: <K extends keyof HistoryFilters>(key: K, value: HistoryFilters[K]) => void;
  fetchHistory: (e?: FormEvent) => Promise<void> | void;
  loadingHistory: boolean;
  applyFiltersToDashboard: (nextFilters: HistoryFilters) => void;
  historyData: DashboardDelivery[];
  goToDetails: (deliveryId: string, fromHistory?: boolean) => void;

  showVehicleModal: boolean;
  closeVehicleModal: () => void;
  vehicles: AdminVehicle[];
  vehicleForm: VehicleForm;
  setVehicleForm: Dispatch<SetStateAction<VehicleForm>>;
  editingVehicleId: string | null;
  loadingVehicle: boolean;
  loadingVehiclesList: boolean;
  vehicleSearch: string;
  setVehicleSearch: Dispatch<SetStateAction<string>>;
  handleSaveVehicle: (e: FormEvent) => Promise<void>;
  startEditVehicle: (v: AdminVehicle) => void;
  cancelEditVehicle: () => void;
  handleToggleVehicle: (v: AdminVehicle) => Promise<void>;
  handleDeleteVehicle: (v: AdminVehicle) => Promise<void>;

  showMarketModal: boolean;
  closeMarketModal: () => void;
  marketForm: MarketForm;
  setMarketForm: Dispatch<SetStateAction<MarketForm>>;
  editingMarketId: string | null;
  loadingMarket: boolean;
  locating: boolean;
  useMyLocation: () => void;
  handleSaveMarket: (e: FormEvent) => Promise<void>;
  startEditMarket: (m: Market) => void;
  cancelEditMarket: () => void;
  handleToggleMarket: (m: Market) => Promise<void>;
  handleDeleteMarket: (m: Market) => Promise<void>;

  showCustomerModal: boolean;
  closeCustomerModal: () => void;
  customersList: AdminCustomer[];
  loadingCustomers: boolean;
  deletingCustomerId: string | null;
  customerFilters: { search: string; marketId: string; type: string };
  setCustomerFilters: Dispatch<
    SetStateAction<{ search: string; marketId: string; type: string }>
  >;
  editingCustomer: AdminCustomer | null;
  customerEditForm: CustomerEditForm;
  setCustomerEditForm: Dispatch<SetStateAction<CustomerEditForm>>;
  savingCustomer: boolean;
  startEditCustomer: (c: AdminCustomer) => void;
  cancelEditCustomer: () => void;
  handleSaveCustomer: (e: FormEvent) => Promise<void>;
  handleDeleteCustomer: (c: AdminCustomer) => Promise<void>;

  showUserModal: boolean;
  closeUserModal: () => void;
  usersList: AdminUser[];
  newUser: UserForm;
  setNewUser: Dispatch<SetStateAction<UserForm>>;
  editingUserId: string | null;
  loadingUser: boolean;
  userFilters: { search: string; role: string; marketId: string };
  setUserFilters: Dispatch<SetStateAction<{ search: string; role: string; marketId: string }>>;
  handleSaveUser: (e: FormEvent) => Promise<void>;
  handleChangeRole: (role: string) => void;
  startEditUser: (u: AdminUser) => void;
  cancelEditUser: () => void;
  handleDeleteUser: (id: string) => Promise<void>;
}

function ModalOriginBadge({ origin }: { origin?: OrderOrigin }) {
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

function ModalVehicleBadge({ vehicle }: { vehicle?: DeliveryVehicle | null }) {
  if (!vehicle) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
      <Car size={10} /> {vehicle.name} · {vehicle.plate}
    </span>
  );
}

export function AdminModals({
  markets,
  activeMarkets,
  showMarketTags,
  showHistoryModal,
  closeHistoryModal,
  filters,
  updateFilter,
  fetchHistory,
  loadingHistory,
  applyFiltersToDashboard,
  historyData,
  goToDetails,
  showVehicleModal,
  closeVehicleModal,
  vehicles,
  vehicleForm,
  setVehicleForm,
  editingVehicleId,
  loadingVehicle,
  loadingVehiclesList,
  vehicleSearch,
  setVehicleSearch,
  handleSaveVehicle,
  startEditVehicle,
  cancelEditVehicle,
  handleToggleVehicle,
  handleDeleteVehicle,
  showMarketModal,
  closeMarketModal,
  marketForm,
  setMarketForm,
  editingMarketId,
  loadingMarket,
  locating,
  useMyLocation,
  handleSaveMarket,
  startEditMarket,
  cancelEditMarket,
  handleToggleMarket,
  handleDeleteMarket,
  showCustomerModal,
  closeCustomerModal,
  customersList,
  loadingCustomers,
  deletingCustomerId,
  customerFilters,
  setCustomerFilters,
  editingCustomer,
  customerEditForm,
  setCustomerEditForm,
  savingCustomer,
  startEditCustomer,
  cancelEditCustomer,
  handleSaveCustomer,
  handleDeleteCustomer,
  showUserModal,
  closeUserModal,
  usersList,
  newUser,
  setNewUser,
  editingUserId,
  loadingUser,
  userFilters,
  setUserFilters,
  handleSaveUser,
  handleChangeRole,
  startEditUser,
  cancelEditUser,
  handleDeleteUser,
}: AdminModalsProps) {
  const searchTerm = filters.search.toLowerCase();
  const filteredHistory = historyData.filter((h) => {
    const summary = getProcessSummary(h.attempts);
    const matchesSearch =
      h.customer.name.toLowerCase().includes(searchTerm) ||
      (h.driver?.name.toLowerCase().includes(searchTerm) ?? false) ||
      (summary.lastPostponeDriver?.name.toLowerCase().includes(searchTerm) ?? false) ||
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

  return (
    <>
      {showHistoryModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl overflow-hidden flex flex-col h-[85vh]">
            <div className="bg-[#1A4B9F] text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Calendar size={18} /> Histórico de Entregas
              </h3>
              <button onClick={closeHistoryModal} className="text-blue-200 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="p-4 bg-slate-50 border-b border-slate-100 shrink-0">
              <form onSubmit={fetchHistory} className="flex flex-col sm:flex-row gap-3 items-end">
                <div className="flex-1 w-full">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Data Inicial
                  </label>
                  <input
                    type="date"
                    value={filters.startDate}
                    onChange={(e) => updateFilter('startDate', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-[#1A4B9F]"
                  />
                </div>
                <div className="flex-1 w-full">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Data Final
                  </label>
                  <input
                    type="date"
                    value={filters.endDate}
                    onChange={(e) => updateFilter('endDate', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-[#1A4B9F]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingHistory}
                  className="bg-[#1A4B9F] text-white px-6 py-2 rounded-lg text-sm font-bold shadow hover:bg-blue-800 disabled:opacity-50
                  h-[38px] w-full sm:w-auto"
                >
                  {loadingHistory ? 'Buscando...' : 'Filtrar'}
                </button>
                <button
                  type="button"
                  onClick={() => applyFiltersToDashboard(filters)}
                  className="bg-emerald-600 text-white px-5 py-2 rounded-lg text-sm font-bold shadow hover:bg-emerald-700 h-[38px] w-full sm:w-auto"
                >
                  Aplicar na visão geral
                </button>
              </form>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Origem</label>
                  <select
                    value={filters.origin}
                    onChange={(e) => updateFilter('origin', e.target.value as 'ALL' | OrderOrigin)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-[#1A4B9F]"
                  >
                    <option value="ALL">Todas (Loja e Delivery)</option>
                    <option value="STORE">Loja</option>
                    <option value="DELIVERY">Delivery</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Motorista
                  </label>
                  <select
                    value={filters.driver}
                    onChange={(e) => updateFilter('driver', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-[#1A4B9F]"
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
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Situação
                  </label>
                  <select
                    value={filters.status}
                    onChange={(e) => updateFilter('status', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-[#1A4B9F]"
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
                <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar por cliente, motorista, veículo, placa ou bairro..."
                  value={filters.search}
                  onChange={(e) => updateFilter('search', e.target.value)}
                  className="w-full border border-slate-300 rounded-lg p-2 pl-9 text-sm bg-white outline-none focus:border-[#1A4B9F]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-0">
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-white sticky top-0 shadow-xs">
                  <tr className="text-slate-400 border-b border-slate-100 text-[11px] uppercase">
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
                <tbody className="text-slate-700">
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td
                        colSpan={showMarketTags ? 10 : 9}
                        className="p-8 text-center text-slate-400 text-sm"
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
                        className="border-b border-slate-50 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <td className="p-4 font-medium text-slate-600">
                          {formatDate(h.createdAt)}{' '}
                          <span className="text-[10px] ml-1">{formatTime(h.createdAt)}</span>
                        </td>
                        <td className="p-4">
                          <ModalOriginBadge origin={h.origin} />
                        </td>
                        <td className="p-4 font-semibold text-slate-800 capitalize">
                          <div className="flex items-center gap-1.5">
                            <span>{h.customer.name}</span>
                            {summary.postponeCount > 0 && (
                              <span
                                title={
                                  summary.lastPostponeDriver
                                    ? `${summary.postponeCount} tentativa(s) adiada(s) · último: ${summary.lastPostponeDriver.name}`
                                    : `${summary.postponeCount} tentativa(s) adiada(s)`
                                }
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
                        <td className="p-4 text-slate-500">{h.customer.neighborhood}</td>
                        <td className="p-4 text-slate-600">
                          {h.driver?.name ? (
                            h.driver.name
                          ) : summary.lastPostponeDriver ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-800 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">
                              Último: {summary.lastPostponeDriver.name}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="p-4">
                          {h.vehicle ? (
                            <ModalVehicleBadge vehicle={h.vehicle} />
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="p-4">
                          <PaymentChips delivery={h} />
                        </td>
                        <td className="p-4">
                          {h.status === 'DELIVERED' ? (
                            <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-emerald-50 text-emerald-700">
                              Finalizada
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
                            <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-amber-50 text-amber-800">
                              Aguardando saída
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-slate-100 text-slate-600">
                              Pendente
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-slate-300">
                          <ChevronRight size={16} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="bg-white border-t border-slate-100 p-3 shrink-0 flex justify-between items-center text-xs text-slate-500 font-semibold flex-wrap gap-2">
              <span>Mostrando {filteredHistory.length} entregas</span>
              <span className="flex items-center gap-4 flex-wrap justify-end">
                <span className="text-emerald-700">Já pagas: {formatBRL(totalPaid)}</span>
                <span className="text-[#E65100]">A cobrar: {formatBRL(totalToCollect)}</span>
                <span className="text-slate-800">Total: {formatBRL(totalPaid + totalToCollect)}</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {showVehicleModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-slate-800 text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Car size={18} /> Gerenciar Veículos
              </h3>
              <button onClick={closeVehicleModal} className="text-slate-300 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="flex flex-col md:flex-row overflow-hidden">
              <div className="w-full md:w-2/5 p-5 border-r border-slate-100 bg-slate-50 overflow-y-auto">
                <h4 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
                  {editingVehicleId ? (
                    <Pencil size={16} className="text-slate-700" />
                  ) : (
                    <Car size={16} className="text-slate-700" />
                  )}
                  {editingVehicleId ? 'Editar Veículo' : 'Novo Veículo'}
                </h4>
                <form onSubmit={handleSaveVehicle} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Modelo / Nome *
                    </label>
                    <input
                      required
                      type="text"
                      value={vehicleForm.name}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, name: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-slate-700 text-sm"
                      placeholder="Ex.: Fiat Fiorino Branca"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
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
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-slate-700 text-sm font-semibold uppercase tracking-wider"
                      placeholder="Ex.: ABC1D23 ou ABC-1234"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Veículos ficam disponíveis para todos os mercados.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={loadingVehicle}
                      className="flex-1 bg-slate-800 text-white font-bold text-sm py-3 rounded-lg shadow-xs hover:bg-slate-900 transition-colors disabled:opacity-50"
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
                        className="px-4 text-sm font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="w-full md:w-3/5 p-5 overflow-y-auto bg-white flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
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
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar por modelo ou placa..."
                    value={vehicleSearch}
                    onChange={(e) => setVehicleSearch(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2 pl-8 text-xs outline-none focus:border-slate-700"
                  />
                </div>

                {loadingVehiclesList ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="animate-spin text-slate-700" size={26} />
                  </div>
                ) : filteredVehicles.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    {vehicles.length === 0
                      ? 'Nenhum veículo cadastrado.'
                      : 'Nenhum veículo encontrado para essa busca.'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {filteredVehicles.map((v) => (
                      <div
                        key={v.id}
                        className={`border rounded-xl p-3 transition-colors ${
                          editingVehicleId === v.id
                            ? 'border-slate-500 bg-slate-50'
                            : v.active
                              ? 'border-slate-200'
                              : 'border-slate-200 bg-slate-50 opacity-70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-slate-800 text-sm flex items-center gap-2 flex-wrap">
                              <span>{v.name}</span>
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 tracking-wider">
                                {v.plate}
                              </span>
                              {!v.active && (
                                <span className="text-[10px] font-bold bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full">
                                  Desativado
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-1">
                              {v._count?.deliveries ?? 0} entrega(s) vinculada(s)
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditVehicle(v)}
                              className="p-1.5 text-slate-400 hover:text-slate-700"
                              title="Editar veículo"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleVehicle(v)}
                              className="text-[11px] font-semibold px-2 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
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
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-indigo-600 text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Store size={18} /> Gerenciar Mercados
              </h3>
              <button onClick={closeMarketModal} className="text-indigo-200 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="flex flex-col md:flex-row overflow-hidden">
              <div className="w-full md:w-2/5 p-5 border-r border-slate-100 bg-slate-50 overflow-y-auto">
                <h4 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
                  {editingMarketId ? (
                    <Pencil size={16} className="text-indigo-600" />
                  ) : (
                    <Store size={16} className="text-indigo-600" />
                  )}
                  {editingMarketId ? 'Editar Mercado' : 'Novo Mercado'}
                </h4>
                <form onSubmit={handleSaveMarket} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Nome *
                    </label>
                    <input
                      required
                      type="text"
                      value={marketForm.name}
                      onChange={(e) => setMarketForm({ ...marketForm, name: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-indigo-600 text-sm"
                      placeholder="Ex.: PreçoBom Centro"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Endereço (opcional)
                    </label>
                    <input
                      type="text"
                      value={marketForm.address}
                      onChange={(e) => setMarketForm({ ...marketForm, address: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-indigo-600 text-sm"
                      placeholder="Rua, número, bairro"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Latitude *
                      </label>
                      <input
                        required
                        type="text"
                        inputMode="decimal"
                        value={marketForm.latitude}
                        onChange={(e) => setMarketForm({ ...marketForm, latitude: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-indigo-600 text-sm"
                        placeholder="-24.4965"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Longitude *
                      </label>
                      <input
                        required
                        type="text"
                        inputMode="decimal"
                        value={marketForm.longitude}
                        onChange={(e) =>
                          setMarketForm({ ...marketForm, longitude: e.target.value })
                        }
                        className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-indigo-600 text-sm"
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
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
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
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-indigo-600 text-sm"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      O motorista conta como "no mercado" dentro deste raio.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={loadingMarket}
                      className="flex-1 bg-indigo-600 text-white font-bold text-sm py-3 rounded-lg shadow-xs hover:bg-indigo-700 transition-colors disabled:opacity-50"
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
                        className="px-4 text-sm font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="w-full md:w-3/5 p-5 overflow-y-auto bg-white">
                <h4 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <Shield size={16} className="text-indigo-600" /> Mercados Cadastrados
                </h4>
                {markets.length === 0 && (
                  <p className="text-sm text-slate-400">Nenhum mercado cadastrado.</p>
                )}
                <div className="space-y-3">
                  {markets.map((m) => (
                    <div
                      key={m.id}
                      className={`border rounded-xl p-3 ${
                        m.active ? 'border-slate-200' : 'border-slate-200 bg-slate-50 opacity-70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-800 text-sm flex items-center gap-2">
                            {m.name}
                            {!m.active && (
                              <span className="text-[10px] font-bold bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full">
                                Desativado
                              </span>
                            )}
                          </p>
                          {m.address && <p className="text-xs text-slate-500">{m.address}</p>}
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {m.latitude.toFixed(5)}, {m.longitude.toFixed(5)} · raio{' '}
                            {m.radiusMeters} m
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1">
                            {m._count?.users ?? 0} caixa(s) · {m._count?.customers ?? 0} cliente(s)
                            · {m._count?.deliveries ?? 0} entrega(s)
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => startEditMarket(m)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600"
                            title="Editar"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() => handleToggleMarket(m)}
                            className="text-[11px] font-semibold px-2 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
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
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col h-[85vh]">
            <div className="bg-amber-600 text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <User size={18} /> Gerenciar Clientes
              </h3>
              <button onClick={closeCustomerModal} className="text-amber-100 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="p-4 bg-slate-50 border-b border-slate-100 shrink-0 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar por nome, telefone, bairro ou rua..."
                    value={customerFilters.search}
                    onChange={(e) =>
                      setCustomerFilters((prev) => ({ ...prev, search: e.target.value }))
                    }
                    className="w-full border border-slate-300 rounded-lg p-2 pl-9 text-sm bg-white outline-none focus:border-amber-600"
                  />
                </div>
                <select
                  value={customerFilters.marketId}
                  onChange={(e) =>
                    setCustomerFilters((prev) => ({ ...prev, marketId: e.target.value }))
                  }
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-amber-600"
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
                  className="w-full border border-slate-300 rounded-lg p-2 text-sm bg-white outline-none focus:border-amber-600"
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
                  <thead className="bg-white sticky top-0 shadow-xs">
                    <tr className="text-slate-400 border-b border-slate-100 text-[11px] uppercase">
                      <th className="p-4 font-medium">Cliente</th>
                      <th className="p-4 font-medium">Telefone</th>
                      <th className="p-4 font-medium">Endereço / Bairro</th>
                      <th className="p-4 font-medium">Mercado</th>
                      <th className="p-4 font-medium text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-700">
                    {filteredCustomers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-slate-400 text-sm">
                          Nenhum cliente encontrado com esses filtros.
                        </td>
                      </tr>
                    )}
                    {filteredCustomers.map((c) => (
                      <tr
                        key={c.id}
                        className={`border-b border-slate-50 transition-colors ${
                          editingCustomer?.id === c.id ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-800 capitalize">
                              {c.name}
                            </span>
                            {c.isRural && (
                              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">
                                <Sprout size={10} /> SÍTIO
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-4 text-slate-500 text-xs">{c.phone || '-'}</td>
                        <td className="p-4 text-slate-600 text-xs whitespace-normal max-w-[260px]">
                          {[c.neighborhood, [c.street, c.number].filter(Boolean).join(', ')]
                            .filter(Boolean)
                            .join(' — ') || '-'}
                        </td>
                        <td className="p-4 text-xs">
                          {c.market?.name ? (
                            <MarketBadge name={c.market.name} />
                          ) : (
                            <span className="text-slate-400">Compartilhado</span>
                          )}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEditCustomer(c)}
                              className="text-slate-400 hover:text-amber-600 transition-colors"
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

            <div className="bg-white border-t border-slate-100 p-3 shrink-0 flex justify-between items-center text-xs text-slate-500 font-semibold">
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
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]">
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
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Sprout
                  size={20}
                  className={
                    customerEditForm.isRural ? 'text-amber-600 mt-0.5' : 'text-slate-400 mt-0.5'
                  }
                />
                <span className="flex-1">
                  <span
                    className={`block text-xs font-extrabold ${
                      customerEditForm.isRural ? 'text-amber-800' : 'text-slate-600'
                    }`}
                  >
                    {customerEditForm.isRural ? 'É SÍTIO / ZONA RURAL' : 'É sítio / zona rural?'}
                  </span>
                  <span className="block text-[11px] text-slate-500 leading-snug">
                    {customerEditForm.isRural
                      ? 'Rua e número ficam opcionais para este cliente.'
                      : 'Marque se o cliente mora em sítio ou zona rural sem endereço formal.'}
                  </span>
                </span>
                <span
                  className={`mt-0.5 w-9 h-5 rounded-full flex items-center px-0.5 transition-colors ${
                    customerEditForm.isRural
                      ? 'bg-amber-500 justify-end'
                      : 'bg-slate-300 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 bg-white rounded-full shadow" />
                </span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Nome *</label>
                  <input
                    required
                    type="text"
                    value={customerEditForm.name}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="Nome do cliente"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={customerEditForm.phone}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="(13) 99999-9999"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Bairro *
                  </label>
                  <input
                    required
                    type="text"
                    value={customerEditForm.neighborhood}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, neighborhood: e.target.value }))
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="Bairro"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Mercado</label>
                  <select
                    value={customerEditForm.marketId}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, marketId: e.target.value }))
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-amber-600 text-sm"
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
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {customerEditForm.isRural ? 'Rua / Estrada (opcional)' : 'Rua / Logradouro *'}
                  </label>
                  <input
                    required={!customerEditForm.isRural}
                    type="text"
                    value={customerEditForm.street}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, street: e.target.value }))
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="Nome da rua"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {customerEditForm.isRural ? 'Número (opc.)' : 'Número *'}
                  </label>
                  <input
                    required={!customerEditForm.isRural}
                    type="text"
                    value={customerEditForm.number}
                    onChange={(e) =>
                      setCustomerEditForm((prev) => ({ ...prev, number: e.target.value }))
                    }
                    className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                    placeholder="123"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Ponto de Referência
                </label>
                <input
                  type="text"
                  value={customerEditForm.reference}
                  onChange={(e) =>
                    setCustomerEditForm((prev) => ({ ...prev, reference: e.target.value }))
                  }
                  className="w-full border border-slate-300 rounded-lg p-2.5 outline-none focus:border-amber-600 text-sm"
                  placeholder="Próximo à praça, portão azul..."
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={cancelEditCustomer}
                  disabled={savingCustomer}
                  className="flex-1 py-3 rounded-lg border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCustomer}
                  className="flex-1 bg-amber-600 text-white font-bold text-sm py-3 rounded-lg shadow-xs hover:bg-amber-700 transition-colors disabled:opacity-50"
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
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-[#1A4B9F] text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold flex items-center gap-2">
                <Users size={18} /> Gerenciar Equipe
              </h3>
              <button onClick={closeUserModal} className="text-blue-200 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="flex flex-col md:flex-row h-full overflow-hidden">
              <div className="w-full md:w-1/3 p-5 border-r border-slate-100 bg-slate-50 overflow-y-auto">
                <h4 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
                  {editingUserId ? (
                    <Pencil size={16} className="text-[#1A4B9F]" />
                  ) : (
                    <UserPlus size={16} className="text-[#1A4B9F]" />
                  )}
                  {editingUserId ? 'Editar Usuário' : 'Novo Usuário'}
                </h4>
                <form onSubmit={handleSaveUser} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Nome Completo *
                    </label>
                    <input
                      required
                      type="text"
                      value={newUser.name}
                      onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                      placeholder="Nome do funcionário"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      E-mail de Acesso *
                    </label>
                    <input
                      required
                      type="email"
                      value={newUser.email}
                      onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                      placeholder="email@precobom.com"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {editingUserId ? 'Nova Senha (opcional)' : 'Senha de Acesso *'}
                    </label>
                    <input
                      required={!editingUserId}
                      type="password"
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                      placeholder={
                        editingUserId ? 'Deixe em branco para manter' : 'Digite uma senha segura'
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Cargo / Função *
                    </label>
                    <select
                      value={newUser.role}
                      onChange={(e) => handleChangeRole(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
                    >
                      <option value="MOTORISTA">Motorista (App Mobile)</option>
                      <option value="CAIXA">Caixa (PWA)</option>
                      <option value="ADMIN">Administrador (PWA)</option>
                    </select>
                    {newUser.role === 'MOTORISTA' && (
                      <p className="text-[11px] text-slate-400 mt-1">
                        Motoristas atendem todos os mercados.
                      </p>
                    )}
                  </div>
                  {newUser.role === 'CAIXA' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Mercado do Caixa *
                      </label>
                      <select
                        required
                        value={newUser.marketId}
                        onChange={(e) => setNewUser({ ...newUser, marketId: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg p-2.5 bg-white outline-none focus:border-[#1A4B9F] focus:ring-1 focus:ring-[#1A4B9F] text-sm"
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
                          Cadastre um mercado antes (menu "Mercados").
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={loadingUser}
                      className="flex-1 bg-[#1A4B9F] text-white font-bold text-sm py-3 rounded-lg shadow-xs hover:bg-blue-800 active:bg-blue-900 transition-colors disabled:opacity-50"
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
                        className="px-4 text-sm font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="w-full md:w-2/3 p-5 overflow-y-auto bg-white flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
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
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Buscar nome ou e-mail..."
                      value={userFilters.search}
                      onChange={(e) =>
                        setUserFilters((prev) => ({ ...prev, search: e.target.value }))
                      }
                      className="w-full border border-slate-300 rounded-lg p-2 pl-8 text-xs outline-none focus:border-[#1A4B9F]"
                    />
                  </div>
                  <select
                    value={userFilters.role}
                    onChange={(e) => setUserFilters((prev) => ({ ...prev, role: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white outline-none focus:border-[#1A4B9F]"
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
                    className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white outline-none focus:border-[#1A4B9F]"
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
                      <tr className="text-slate-400 border-b border-slate-100 text-[11px] uppercase">
                        <th className="pb-3 font-medium">Nome</th>
                        <th className="pb-3 font-medium">E-mail</th>
                        <th className="pb-3 font-medium">Cargo</th>
                        <th className="pb-3 font-medium">Mercado</th>
                        <th className="pb-3 font-medium text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-700">
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-400 text-sm">
                            Nenhum usuário encontrado.
                          </td>
                        </tr>
                      )}
                      {filteredUsers.map((u) => (
                        <tr
                          key={u.id}
                          className={`border-b border-slate-50 transition-colors ${
                            editingUserId === u.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3 font-semibold text-slate-800 capitalize">{u.name}</td>
                          <td className="py-3 text-slate-500">{u.email}</td>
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
                          <td className="py-3 text-slate-500 text-xs">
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
                                className="text-slate-400 hover:text-[#1A4B9F] transition-colors"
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
    </>
  );
}
