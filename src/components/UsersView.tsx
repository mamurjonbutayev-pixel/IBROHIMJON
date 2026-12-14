import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Shield, Trash2 } from 'lucide-react';
import type { UserProfile, UserRole } from '../types.ts';

interface UsersViewProps {
  currentUser: UserProfile;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

export default function UsersView({ currentUser, authFetch }: UsersViewProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('metodist');
  const [creating, setCreating] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/users');
      const data = (await res.json()) as { users?: UserProfile[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Yuklab bo‘lmadi');
      setUsers(data.users ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await authFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({ fullName, username, email, password, role }),
      });
      const data = (await res.json()) as { user?: UserProfile; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Yaratib bo‘lmadi');
      setFullName('');
      setUsername('');
      setEmail('');
      setPassword('');
      setRole('metodist');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (id: number, nextRole: UserRole) => {
    setError(null);
    try {
      const res = await authFetch(`/api/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Yangilab bo‘lmadi');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/users/${id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'O‘chirib bo‘lmadi');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center gap-3">
        <Shield className="w-5 h-5 text-blue-700" />
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Foydalanuvchilar va rollar
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Administrator va metodistlar uchun login, parol va tizim huquqlarini boshqaring.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Create User Form */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
      >
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1">To‘liq ism (F.I.Sh.)</label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Masalan: Alimova Nargiza"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Login</label>
          <input
            type="text"
            required
            minLength={3}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="metodist1"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Parol</label>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Kamida 6 ta belgi"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Roli</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="metodist">Metodist</option>
            <option value="admin">Administrator</option>
          </select>
        </div>
        <div>
          <button
            type="submit"
            disabled={creating}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Qo‘shish</span>
          </button>
        </div>
      </form>

      {/* Users List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Yuklanmoqda...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Foydalanuvchi</th>
                  <th className="text-left font-medium px-4 py-3">Login / Email</th>
                  <th className="text-left font-medium px-4 py-3">Roli</th>
                  <th className="text-right font-medium px-5 py-3">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-slate-900">
                      {u.fullName || u.email}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {u.username ? `${u.username} · ` : ''}
                      {u.email}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        disabled={u.id === currentUser.id}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                        className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-md bg-white disabled:opacity-60"
                      >
                        <option value="admin">Administrator</option>
                        <option value="metodist">Metodist</option>
                      </select>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {u.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => handleDelete(u.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                          title="O‘chirish"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
