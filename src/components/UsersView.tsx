import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Mail, Plus, Shield, Trash2 } from 'lucide-react';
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
  const [email, setEmail] = useState('');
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
        body: JSON.stringify({ fullName, email, role }),
      });
      const data = (await res.json()) as { user?: UserProfile; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Taklifnoma yaratib bo‘lmadi');
      setFullName('');
      setEmail('');
      setRole('metodist');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (uid: string, nextRole: UserRole) => {
    setError(null);
    try {
      const res = await authFetch(`/api/users/${encodeURIComponent(uid)}`, {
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

  const handleDelete = async (uid: string) => {
    setError(null);
    try {
      const res = await authFetch(`/api/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'O‘chirib bo‘lmadi');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex items-center gap-3 shadow-xs">
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
          <Shield className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Foydalanuvchilar va rollar
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Administrator va metodistlarni Google elektron pochta orqali taklif qiling va huquqlarini boshqaring.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Invite User Form */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-slate-200 rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end shadow-xs"
      >
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1">To‘liq ism (F.I.Sh.)</label>
          <input
            type="text"
            required
            maxLength={160}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Masalan: Alimova Nargiza"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div className="lg:col-span-1">
          <label className="block text-xs font-medium text-slate-700 mb-1">Google elektron pochta</label>
          <div className="relative">
            <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="metodist@gmail.com"
              className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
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
            <span>Taklif qilish</span>
          </button>
        </div>
      </form>

      {/* Users List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Yuklanmoqda...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Foydalanuvchi</th>
                  <th className="text-left font-medium px-4 py-3">Elektron pochta</th>
                  <th className="text-left font-medium px-4 py-3">Holati</th>
                  <th className="text-left font-medium px-4 py-3">Roli</th>
                  <th className="text-right font-medium px-5 py-3">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isInvited = u.status === 'invited';
                  const isSelf = u.uid === currentUser.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-semibold text-slate-900">
                        {u.fullName || u.email}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{u.email}</td>
                      <td className="px-4 py-3 text-xs font-medium">
                        {isInvited ? (
                          <span className="text-amber-700">Taklif kutilmoqda</span>
                        ) : (
                          <span className="text-emerald-700">Faol</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={u.role}
                          disabled={isSelf || isInvited}
                          onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole)}
                          className="px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-md bg-white disabled:opacity-60"
                        >
                          <option value="admin">Administrator</option>
                          <option value="metodist">Metodist</option>
                        </select>
                      </td>
                      <td className="px-5 py-3 text-right">
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleDelete(u.uid)}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                            title="O‘chirish"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
