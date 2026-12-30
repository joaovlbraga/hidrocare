"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useEffect, useState } from "react";
import {
  ClipboardPlus,
  Droplets,
  LayoutDashboard,
  LogOut,
  Menu,
  UserPlus,
  UsersRound,
  X,
  KeyRound,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DevToolsHider } from "@/components/devtools-hider";

const navItems = [
  { href: "/", label: "Visão geral", icon: LayoutDashboard, roles: ["CLINICAL", "ADMIN", "DEVELOPER"], group: "clinical" as const },
  { href: "/registros", label: "Registros", icon: ClipboardPlus, roles: ["CLINICAL", "ADMIN", "DEVELOPER"], group: "clinical" as const },
  { href: "/pacientes", label: "Pacientes", icon: UsersRound, roles: ["CLINICAL", "ADMIN", "DEVELOPER"], group: "clinical" as const },
  { href: "/usuarios", label: "Usuários", icon: UserPlus, roles: ["ADMIN", "DEVELOPER"], group: "admin" as const },
];

function getInitials(name?: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<{ full_name: string; username: string; role: string; name?: string } | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const pathname = usePathname();
  const role = user?.role;

  useEffect(() => {
    apiFetch("/auth/me")
      .then((u: any) => setUser(u))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (role === "CLINICAL" && pathname === "/usuarios") {
      location.href = "/";
    }
  }, [role, pathname]);

  const items = navItems.filter((item) => role && item.roles.includes(role));
  const clinicalItems = items.filter((item) => item.group === "clinical");
  const adminItems = items.filter((item) => item.group === "admin");

  function isActiveRoute(href: string) {
    return href === "/" ? pathname === "/" : Boolean(pathname?.startsWith(href));
  }

  function linkClass(href: string) {
    const active = isActiveRoute(href);
    return cn(
      "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-all duration-150",
      active
        ? "bg-hospital-50/95 text-hospital-900 font-semibold ring-1 ring-inset ring-hospital-200/70"
        : "font-medium text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
    );
  }

  function iconClass(href: string) {
    const active = isActiveRoute(href);
    return cn(
      "h-[18px] w-[18px] shrink-0 transition-colors",
      active ? "text-hospital-700" : "text-slate-400 group-hover:text-slate-600"
    );
  }

  function signOut() {
    sessionStorage.removeItem("access_token");
    location.href = "/login";
  }

  function openPasswordModal() {
    setPwdModalOpen(true);
    setPwdError("");
    setPwdSuccess("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPwdError("");
    setPwdSuccess("");

    if (newPassword !== confirmPassword) {
      setPwdError("As novas senhas não coincidem.");
      return;
    }
    if (newPassword.length < 8) {
      setPwdError("A nova senha deve ter no mínimo 8 caracteres.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v1/auth/me/password", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionStorage.getItem("access_token")}`,
        },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });

      if (res.status === 204) {
        setPwdSuccess("Senha atualizada com sucesso!");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        const data = await res.json().catch(() => null);
        setPwdError(data?.detail || "Erro ao atualizar a senha.");
      }
    } catch {
      setPwdError("Erro de comunicação com o servidor.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const displayName = user ? user.full_name || user.name || user.username || "" : "";
  const roleLabel =
    role === "ADMIN"
      ? "Administrador"
      : role === "CLINICAL"
        ? "Enfermeiro"
        : role === "DEVELOPER"
          ? "Desenvolvedor"
          : "Profissional";

  const roleBadgeTone =
    role === "ADMIN"
      ? "bg-emerald-50 text-emerald-800 ring-emerald-200/80"
      : role === "DEVELOPER"
        ? "bg-indigo-50 text-indigo-800 ring-indigo-200/80"
        : "bg-hospital-50 text-hospital-800 ring-hospital-200/80";

  return (
    <div className="flex-1 bg-canvas text-slate-900 lg:flex print:bg-white print:min-h-0">
      <DevToolsHider role={role} />

      {/* Desktop Institutional Clinical Rail */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/85 bg-white px-4 py-5 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto print:hidden">
        <div className="space-y-7">
          {/* Brand Lockup */}
          <Link
            href="/"
            className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-slate-50/80"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-hospital-700 text-white shadow-sm ring-1 ring-inset ring-white/15">
              <Droplets className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[16px] font-bold leading-tight tracking-tight text-hospital-950">
                HidroCare
              </p>
              <p className="text-[11px] font-medium tracking-wide text-slate-500 mt-0.5">
                UTI • Balanço Hídrico
              </p>
            </div>
          </Link>

          {/* Grouped Clinical Navigation */}
          <nav aria-label="Navegação principal" className="space-y-5">
            {clinicalItems.length > 0 && (
              <div className="space-y-1">
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-400">
                  Assistencial
                </p>
                {clinicalItems.map((item) => {
                  const active = isActiveRoute(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={linkClass(item.href)}
                    >
                      {active && (
                        <span
                          className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-hospital-700"
                          aria-hidden="true"
                        />
                      )}
                      <item.icon
                        className={iconClass(item.href)}
                        strokeWidth={active ? 2.25 : 1.85}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}

            {adminItems.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-400">
                  Administração
                </p>
                {adminItems.map((item) => {
                  const active = isActiveRoute(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={linkClass(item.href)}
                    >
                      {active && (
                        <span
                          className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-hospital-700"
                          aria-hidden="true"
                        />
                      )}
                      <item.icon
                        className={iconClass(item.href)}
                        strokeWidth={active ? 2.25 : 1.85}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </nav>
        </div>

        {/* Polished Bottom User Card */}
        <div className="border-t border-slate-200/80 pt-4 space-y-2">
          {user && (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-canvas/80 px-3 py-2.5">
              <span
                aria-hidden="true"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-hospital-700/10 text-xs font-bold text-hospital-800 ring-1 ring-inset ring-hospital-700/15"
              >
                {getInitials(displayName)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-slate-900 leading-tight">
                  {displayName}
                </p>
                <span
                  className={cn(
                    "mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset",
                    roleBadgeTone
                  )}
                >
                  {roleLabel}
                </span>
              </div>
            </div>
          )}

          <div className="space-y-0.5 pt-1">
            <button
              type="button"
              onClick={openPasswordModal}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-900"
            >
              <KeyRound className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              Alterar Minha Senha
            </button>

            <button
              type="button"
              onClick={signOut}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              Sair da conta
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <div className="sticky top-0 z-40 border-b border-slate-200/85 bg-white/95 backdrop-blur lg:hidden print:hidden">
        <div className="flex h-15 items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-hospital-700 text-white shadow-sm">
              <Droplets className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold leading-tight text-hospital-950">HidroCare</p>
              <p className="text-[11px] font-medium text-slate-500">UTI • Balanço Hídrico</p>
            </div>
          </Link>

          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <nav aria-label="Navegação móvel" className="flex flex-col gap-1 border-t border-slate-200/85 bg-white p-4">
            {items.map((item) => {
              const active = isActiveRoute(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={linkClass(item.href)}
                  onClick={() => setMobileOpen(false)}
                >
                  <item.icon className={iconClass(item.href)} aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
            {user && (
              <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-canvas px-3 py-2.5">
                <span
                  aria-hidden="true"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-hospital-700/10 text-xs font-bold text-hospital-800"
                >
                  {getInitials(displayName)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{displayName}</p>
                  <p className="text-xs text-slate-500">{roleLabel}</p>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openPasswordModal();
              }}
              className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <KeyRound className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              Alterar Minha Senha
            </button>
            <button
              type="button"
              onClick={signOut}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              Sair da conta
            </button>
          </nav>
        )}
      </div>

      {/* Main Content Area */}
      <main
        className={cn(
          "flex-1 min-w-0 print:p-0",
          pathname === "/registros" ? "p-3 sm:p-4 md:p-6" : "px-4 py-5 sm:px-6 lg:px-8 lg:py-7"
        )}
      >
        <div className={cn("mx-auto", pathname === "/registros" ? "w-full max-w-none" : "max-w-7xl")}>
          {children}
        </div>
      </main>

      {/* Password Change Modal */}
      <Dialog open={pwdModalOpen} onOpenChange={setPwdModalOpen}>
        <DialogContent className="sm:max-w-[425px] rounded-xl border-slate-200/90">
          <form onSubmit={handlePasswordChange}>
            <DialogHeader>
              <DialogTitle>Alterar Minha Senha</DialogTitle>
              <DialogDescription>
                Atualize sua senha de acesso ao sistema.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
              {pwdError && <Alert variant="error">{pwdError}</Alert>}
              {pwdSuccess && <Alert variant="success">{pwdSuccess}</Alert>}

              <div>
                <Label htmlFor="current-password">Senha Atual</Label>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="new-password">Nova Senha</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="confirm-password">Confirmar Nova Senha</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <DialogClose asChild>
                <Button type="button" variant="outline" size="sm">
                  Cancelar
                </Button>
              </DialogClose>
              <Button type="submit" size="sm" loading={isSubmitting} disabled={isSubmitting}>
                {isSubmitting ? "Salvando..." : "Salvar Senha"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
