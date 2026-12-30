"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Pencil,
  ShieldAlert,
  Search,
  Trash2,
  UserX,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { isPrivilegedRole } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type User = {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: string;
};

type UserListProps = {
  refreshTrigger?: number;
};

const ROLE_LABELS: Record<string, string> = {
  CLINICAL: "Equipe assistencial",
  ADMIN: "Administrador",
  DEVELOPER: "Desenvolvedor",
};

const ROLE_BADGE_CLASSES: Record<string, string> = {
  CLINICAL: "bg-hospital-50 text-hospital-800 ring-hospital-200/80",
  ADMIN: "bg-status-stable-bg text-status-stable-fg ring-status-stable-border",
  DEVELOPER: "bg-indigo-50 text-indigo-800 ring-indigo-200/80",
};

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

function getInitials(fullName: string, username: string): string {
  const parts = (fullName || username).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatPhone(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return trimmed;
}

export function UserList({ refreshTrigger = 0 }: UserListProps) {
  const [role, setRole] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  // Reset password modal state
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetSaving, setResetSaving] = useState(false);
  const [resetMessage, setResetMessage] = useState<{ text: string; ok: boolean } | null>(null);

  // Edit username modal state (Developer only, CLINICAL targets)
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editUsername, setEditUsername] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Soft-delete confirmation modal state (Developer only)
  const [deleteUser, setDeleteUser] = useState<User | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Search, filter & pagination state
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const fetchUsers = useCallback(async (userRole: string) => {
    const data: User[] = await apiFetch("/auth/users");
    if (!data) return;
    if (userRole === "ADMIN") {
      setUsers(data.filter((u) => u.role === "CLINICAL"));
    } else {
      setUsers(data);
    }
  }, []);

  useEffect(() => {
    apiFetch("/auth/me")
      .then((user) => {
        if (!user) return Promise.reject("Unauthorized");
        setRole(user.role);
        setCurrentUserId(user.id);
        if (isPrivilegedRole(user.role)) {
          return fetchUsers(user.role);
        }
        return Promise.reject("Unauthorized");
      })
      .catch(() => {})
      .finally(() => {
        setLoading(false);
      });
  }, [fetchUsers]);

  useEffect(() => {
    if (refreshTrigger > 0 && role && isPrivilegedRole(role)) {
      fetchUsers(role).catch(() => {});
    }
  }, [refreshTrigger, role, fetchUsers]);

  // Reset to page 1 when search, role filter, or page size changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, roleFilter, pageSize]);

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    return (
      u.username.toLowerCase().includes(term) ||
      (u.full_name && u.full_name.toLowerCase().includes(term)) ||
      (u.phone && u.phone.toLowerCase().includes(term))
    );
  });

  const totalFiltered = filteredUsers.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  // Clamp currentPage if deleting the last item on the current page shrinks totalPages
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  if (loading) return null;
  if (role !== "ADMIN" && role !== "DEVELOPER") return null;

  const isDeveloper = role === "DEVELOPER";
  const startIndex = (safePage - 1) * pageSize;
  const paginatedUsers = filteredUsers.slice(startIndex, startIndex + pageSize);
  const displayStart = totalFiltered === 0 ? 0 : startIndex + 1;
  const displayEnd = Math.min(startIndex + pageSize, totalFiltered);

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetUser) return;
    if (newPassword.length < 8) {
      setResetMessage({ text: "A senha deve ter ao menos 8 caracteres.", ok: false });
      return;
    }

    setResetSaving(true);
    setResetMessage(null);
    try {
      await apiFetch(`/auth/users/${resetUser.id}/password`, {
        method: "PATCH",
        body: JSON.stringify({ new_password: newPassword }),
      });
      setResetMessage({ text: "Senha redefinida com sucesso.", ok: true });
      setTimeout(() => {
        closeResetModal();
      }, 2000);
    } catch (error) {
      setResetMessage({ text: error instanceof Error ? error.message : "Erro ao redefinir senha", ok: false });
    } finally {
      setResetSaving(false);
    }
  }

  function closeResetModal() {
    setResetUser(null);
    setNewPassword("");
    setResetMessage(null);
    setResetSaving(false);
  }

  function openEditModal(user: User) {
    setEditUser(user);
    setEditUsername(user.username);
    setEditError(null);
    setEditSaving(false);
  }

  function closeEditModal() {
    setEditUser(null);
    setEditUsername("");
    setEditError(null);
    setEditSaving(false);
  }

  async function handleEditUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    const trimmed = editUsername.trim();
    if (!trimmed) {
      setEditError("O nome de usuário não pode ser vazio.");
      return;
    }
    if (/\s/.test(trimmed)) {
      setEditError("O nome de usuário não pode conter espaços.");
      return;
    }

    setEditSaving(true);
    setEditError(null);
    try {
      await apiFetch(`/auth/users/${editUser.id}`, {
        method: "PATCH",
        body: JSON.stringify({ username: trimmed }),
      });
      closeEditModal();
      if (role) {
        await fetchUsers(role);
      }
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Erro ao atualizar nome de usuário");
    } finally {
      setEditSaving(false);
    }
  }

  function openDeleteModal(user: User) {
    setDeleteUser(user);
    setDeleteError(null);
    setDeleteSaving(false);
  }

  function closeDeleteModal() {
    setDeleteUser(null);
    setDeleteError(null);
    setDeleteSaving(false);
  }

  async function handleConfirmDelete() {
    if (!deleteUser) return;
    setDeleteSaving(true);
    setDeleteError(null);
    try {
      await apiFetch(`/auth/users/${deleteUser.id}`, {
        method: "DELETE",
      });
      closeDeleteModal();
      if (role) {
        await fetchUsers(role);
      }
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Erro ao remover acesso do usuário");
    } finally {
      setDeleteSaving(false);
    }
  }

  const trimmedEditUsername = editUsername.trim();
  const isEditUnchangedOrEmpty =
    !editUser ||
    trimmedEditUsername.length === 0 ||
    trimmedEditUsername.toLowerCase() === editUser.username.toLowerCase();

  const isFiltered = searchTerm.trim().length > 0 || roleFilter !== "ALL";
  const countLabel = isFiltered
    ? `${totalFiltered} de ${users.length}`
    : `${users.length} ${users.length === 1 ? "usuário" : "usuários"}`;

  return (
    <section className="mt-10" aria-labelledby="users-list-heading">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <h2 id="users-list-heading" className="text-lg font-semibold tracking-tight text-slate-950">
            Usuários do Sistema
          </h2>
          <Badge variant="info" className="font-mono tabular-nums font-semibold whitespace-nowrap">
            {countLabel}
          </Badge>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {isDeveloper && (
            <div className="w-full sm:w-48 shrink-0">
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger aria-label="Filtrar por perfil" className="bg-white h-10">
                  <SelectValue placeholder="Todos os perfis" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos os perfis</SelectItem>
                  <SelectItem value="CLINICAL">Equipe assistencial</SelectItem>
                  <SelectItem value="ADMIN">Administrador</SelectItem>
                  <SelectItem value="DEVELOPER">Desenvolvedor</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="relative w-full sm:w-72 md:w-80 min-w-[260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" aria-hidden="true" />
            <Input
              type="text"
              aria-label="Buscar usuários"
              placeholder="Buscar nome, usuário ou telefone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 pr-9 bg-white h-10"
            />
            {searchTerm && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      <TooltipProvider delayDuration={200}>
        <div className="rounded-xl border border-slate-200/85 bg-white shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-canvas/80 border-b border-slate-200/85 text-[11px] font-semibold uppercase tracking-[0.07em] text-slate-500">
                <tr>
                  <th scope="col" className="py-3 px-4 font-semibold">Usuário</th>
                  <th scope="col" className="py-3 px-4 font-semibold whitespace-nowrap">Contato</th>
                  <th scope="col" className="py-3 px-4 font-semibold whitespace-nowrap">Perfil</th>
                  <th scope="col" className="py-3 px-4 font-semibold text-right whitespace-nowrap w-[132px]">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedUsers.map((user) => {
                  const formattedPhone = formatPhone(user.phone);
                  const roleClass = ROLE_BADGE_CLASSES[user.role] || "bg-slate-100 text-slate-700 ring-slate-200";
                  return (
                    <tr key={user.id} className="hover:bg-canvas/60 transition-colors">
                      <td className="py-3 px-4 align-middle">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            aria-hidden="true"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-hospital-700/10 text-xs font-bold text-hospital-800 ring-1 ring-inset ring-hospital-700/15"
                          >
                            {getInitials(user.full_name, user.username)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-950 leading-tight truncate">
                              {user.full_name}
                            </p>
                            <p className="text-xs text-slate-500 font-mono leading-tight mt-0.5 truncate">
                              @{user.username}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 align-middle text-slate-600">
                        {formattedPhone || user.email ? (
                          <div className="flex flex-col gap-0.5">
                            {formattedPhone && (
                              <span className="font-mono text-xs tabular-nums whitespace-nowrap text-slate-700">
                                {formattedPhone}
                              </span>
                            )}
                            {user.email && (
                              <span className="text-xs text-slate-500 truncate max-w-[240px]">
                                {user.email}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 align-middle whitespace-nowrap">
                        <Badge className={`whitespace-nowrap ${roleClass}`}>
                          {ROLE_LABELS[user.role] || user.role}
                        </Badge>
                      </td>

                      <td className="py-2.5 px-4 align-middle text-right whitespace-nowrap w-[132px]">
                        <div className="inline-flex items-center justify-end gap-1">
                          {isDeveloper && user.role === "CLINICAL" && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Editar nome de usuário de ${user.full_name}`}
                                  title="Editar nome de usuário"
                                  className="h-8 w-8 text-slate-500 hover:text-hospital-700 hover:bg-hospital-50"
                                  onClick={() => openEditModal(user)}
                                >
                                  <Pencil className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Editar nome de usuário</TooltipContent>
                            </Tooltip>
                          )}

                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Redefinir senha de ${user.full_name}`}
                                title="Redefinir senha"
                                className="h-8 w-8 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                onClick={() => setResetUser(user)}
                              >
                                <KeyRound className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Redefinir senha</TooltipContent>
                          </Tooltip>

                          {isDeveloper && user.id !== currentUserId && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Remover acesso de ${user.full_name}`}
                                  title="Remover acesso"
                                  className="h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50"
                                  onClick={() => openDeleteModal(user)}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Remover acesso</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {paginatedUsers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                      {isFiltered ? "Nenhum usuário encontrado para os filtros aplicados." : "Nenhum usuário encontrado."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-200/85 bg-canvas/75 px-4 py-3 text-xs text-slate-600">
            <p className="font-mono tabular-nums">
              {totalFiltered === 0
                ? "Mostrando 0 de 0 usuários"
                : `Mostrando ${displayStart}–${displayEnd} de ${totalFiltered} ${totalFiltered === 1 ? "usuário" : "usuários"}`}
            </p>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
              <div className="flex items-center gap-2">
                <span className="text-slate-500 whitespace-nowrap">Por página</span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(value) => setPageSize(Number(value))}
                >
                  <SelectTrigger aria-label="Usuários por página" className="h-8 w-[72px] bg-white text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-xs font-medium"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Anterior
                </Button>
                <span className="px-2 text-slate-600 tabular-nums whitespace-nowrap">
                  Página {safePage} de {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-xs font-medium"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Próxima
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </TooltipProvider>

      {/* Reset Password Modal */}
      <Dialog open={!!resetUser} onOpenChange={(open) => !open && closeResetModal()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-hospital-600" />
              Redefinir Senha — @{resetUser?.username}
            </DialogTitle>
            <DialogDescription>
              Defina uma nova senha de acesso para <strong>{resetUser?.full_name}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleResetPassword} className="space-y-4 pt-4">
            <div>
              <Label htmlFor="new_password">Nova Senha</Label>
              <Input
                id="new_password"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5"
                placeholder="Mínimo 8 caracteres"
                disabled={resetSaving || resetMessage?.ok}
              />
            </div>

            {resetMessage && (
              <Alert variant={resetMessage.ok ? "success" : "error"}>
                {resetMessage.text}
              </Alert>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeResetModal}
                disabled={resetSaving || resetMessage?.ok}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={resetSaving || resetMessage?.ok} loading={resetSaving}>
                Salvar Nova Senha
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Username Modal (Developer only) */}
      <Dialog open={!!editUser} onOpenChange={(open) => !open && closeEditModal()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-hospital-600" />
              Editar nome de usuário
            </DialogTitle>
            <DialogDescription>
              Atualize o nome de usuário de <strong>{editUser?.full_name}</strong> (@{editUser?.username}).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleEditUsername} className="space-y-4 pt-4">
            <div>
              <Label htmlFor="edit_username">Novo nome de usuário</Label>
              <Input
                id="edit_username"
                type="text"
                required
                minLength={3}
                maxLength={60}
                value={editUsername}
                onChange={(e) => {
                  setEditUsername(e.target.value);
                  if (editError) setEditError(null);
                }}
                className="mt-1.5"
                placeholder="usuario.sobrenome"
                disabled={editSaving}
              />
            </div>

            {editError && <Alert variant="error">{editError}</Alert>}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeEditModal}
                disabled={editSaving}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isEditUnchangedOrEmpty || editSaving}
                loading={editSaving}
              >
                Salvar alteração
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Soft Delete Confirmation Modal (Developer only) */}
      <Dialog open={!!deleteUser} onOpenChange={(open) => !open && closeDeleteModal()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <UserX className="h-5 w-5 text-red-600" />
              Remover acesso — @{deleteUser?.username}
            </DialogTitle>
            <DialogDescription>
              Tem certeza que deseja remover o acesso de <strong>{deleteUser?.full_name}</strong>?
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <Alert variant="warning">
              O usuário perderá o acesso ao HidroCare imediatamente e não poderá mais fazer login.
              Todos os registros clínicos históricos (balanço hídrico e sinais vitais) lançados por este
              profissional serão preservados integralmente para auditoria.
            </Alert>

            {deleteError && <Alert variant="error">{deleteError}</Alert>}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeDeleteModal}
                disabled={deleteSaving}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleConfirmDelete}
                disabled={deleteSaving}
                loading={deleteSaving}
              >
                Confirmar remoção
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
