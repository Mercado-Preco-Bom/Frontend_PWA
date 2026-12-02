import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import logoImg from '../../assets/PBImagem.jpeg';
import { getSession, saveSession } from '../../utils/auth';

function getLoginErrorMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) {
    return 'Ocorreu um erro inesperado ao entrar. Tente novamente.';
  }

  if (error.code === 'ECONNABORTED') {
    return 'O servidor demorou para responder. Aguarde alguns segundos e tente novamente.';
  }

  if (!error.response) {
    return 'Não foi possível conectar ao servidor. Verifique sua internet ou aguarde o sistema iniciar.';
  }

  const status = error.response.status;
  const data = error.response.data as { error?: string; message?: string } | undefined;
  const serverMessage =
    typeof data?.error === 'string' && data.error.trim() !== ''
      ? data.error.trim()
      : typeof data?.message === 'string' && data.message.trim() !== ''
        ? data.message.trim()
        : null;

  if (status === 400 || status === 401) {
    return serverMessage || 'E-mail ou senha incorretos. Verifique seus dados e tente novamente.';
  }

  if (status === 403) {
    return serverMessage || 'Acesso bloqueado. Sua conta ou mercado pode estar desativado.';
  }

  if (status === 404) {
    return serverMessage || 'Serviço de login não encontrado. Contate o administrador.';
  }

  if (status === 429) {
    return 'Muitas tentativas de login. Aguarde um instante antes de tentar novamente.';
  }

  if (status >= 500) {
    return serverMessage || 'Erro interno no servidor. Tente novamente em alguns instantes.';
  }

  return serverMessage || 'Não foi possível fazer login. Verifique seu e-mail e sua senha.';
}

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const user = getSession();
    if (!user) return;
    if (user.role === 'ADMIN') navigate('/admin', { replace: true });
    else if (user.role !== 'DRIVER') navigate('/caixa', { replace: true });
  }, [navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();

    if (!cleanEmail || !password) {
      setErrorMessage('Preencha o e-mail e a senha para continuar.');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const response = await axios.post(`${import.meta.env.VITE_API_URL}/users/login`, {
        email: cleanEmail,
        password,
      });
      const { user, token } = response.data;

      if (!user || !token) {
        setErrorMessage('Resposta inválida do servidor. Tente novamente.');
        return;
      }

      if (user.role === 'DRIVER') {
        setErrorMessage('Acesso negado. Motoristas devem utilizar o aplicativo móvel.');
        return;
      }

      saveSession(user, token);
      navigate(user.role === 'ADMIN' ? '/admin' : '/caixa');
    } catch (error) {
      console.error(error);
      setErrorMessage(getLoginErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full rounded-xl border border-gray-300 bg-white px-4 py-4 text-base text-gray-800 placeholder-gray-400 outline-none transition focus:border-[#2B4FA8] focus:ring-2 focus:ring-[#2B4FA8]/20';

  return (
    <div className="min-h-screen w-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-10">
          <div className="h-24 w-24 rounded-full overflow-hidden shadow-md ring-1 ring-black/5">
            <img src={logoImg} alt="Logo PreçoBom" className="h-full w-full object-cover" />
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight">
            <span className="text-[#2E3192]">Preço</span>
            <span className="text-[#E53E3E]">Bom</span>
          </h1>
          <p className="mt-1 text-sm text-gray-500">Acesso ao Sistema</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              <AlertCircle size={18} className="mt-0.5 flex-shrink-0 text-[#E53E3E]" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-gray-700 mb-2">E-mail</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={e => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              className={inputClass}
              placeholder="Digite seu e-mail"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-semibold text-gray-700 mb-2">Senha</label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={e => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className={`${inputClass} pr-12`}
                placeholder="Digite sua senha"
              />
              <button
                type="button"
                onClick={() => setShowPassword(v => !v)}
                aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}
                className="absolute inset-y-0 right-0 flex items-center px-4 text-gray-400 hover:text-gray-600"
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#2B4FA8] text-white font-bold text-base py-4 mt-4 rounded-xl shadow-md hover:bg-[#244590] active:bg-[#1E3A7A] transition-colors disabled:opacity-60"
          >
            {loading ? 'Entrando...' : 'Entrar no Sistema'}
          </button>
        </form>
      </div>
    </div>
  );
}