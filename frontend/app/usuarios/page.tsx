"use client";

import { FormEvent, useState, useEffect } from "react";
import { UserPlus, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { FormPanel } from "@/components/form-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiFetch } from "@/lib/api";
import { UserList } from "@/components/user-list";

export default function UsersPage() {
  const [role, setRole] = useState("CLINICAL");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [currentUserRole, setCurrentUserRole] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    apiFetch("/auth/me")
      .then((user) => setCurrentUserRole(user.role))
      .catch(() => {});
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password"));
    if (password.length < 8) return setMessage({ text: "A senha deve ter ao menos 8 caracteres.", ok: false });

    setSaving(true);
    try {
      await apiFetch("/auth/users", {
        method: "POST",
        body: JSON.stringify({
          username: data.get("username"),
          full_name: data.get("full_name"),
          email: data.get("email") || null,
          phone: data.get("phone") || null,
          password,
          role,
        }),
      });
      form.reset();
      setRole("CLINICAL");
      setMessage({ text: "Usuário criado e salvo no banco de dados.", ok: true });
      setRefreshTrigger((prev) => prev + 1);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Erro ao criar usuário", ok: false });
    } finally {
      setSaving(false);
    }
  }

  const asideContent = (
    <Card className="border-slate-200/85 bg-white shadow-card">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-hospital-50 text-hospital-700 ring-1 ring-inset ring-hospital-200/70">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <CardTitle className="text-sm font-semibold text-slate-950">Segurança e RBAC</CardTitle>
            <CardDescription className="text-xs">Perfis e níveis de acesso</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-xs text-slate-600 leading-relaxed pt-2 border-t border-slate-100">
        <p>
          <strong className="text-slate-900">Equipe assistencial:</strong> Permite visualizar o dashboard e registrar balanço hídrico.
        </p>
        <p>
          <strong className="text-slate-900">Administrador:</strong> Acesso completo, incluindo cadastro de pacientes e gestão de usuários.
        </p>
        <p>
          <strong className="text-slate-900">Desenvolvedor:</strong> Acesso técnico voltado para operações de engenharia e ferramentas de desenvolvimento.
        </p>
      </CardContent>
    </Card>
  );

  return (
    <AppShell>
      <FormPanel
        title="Criar usuário"
        description="Cadastre os acessos profissionais da equipe. Esta operação é restrita a administradores."
        aside={asideContent}
      >
        <form onSubmit={submit} className="space-y-6">
          <div className="space-y-4 pb-5 border-b border-slate-100">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
              1. Identificação do Profissional
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="full_name">Nome completo</Label>
                <Input id="full_name" required name="full_name" placeholder="Nome completo do profissional" />
              </div>

              <div>
                <Label htmlFor="username">Usuário</Label>
                <Input id="username" required name="username" className="font-mono" placeholder="usuario.sobrenome" />
              </div>

              <div>
                <Label htmlFor="phone">Telefone / WhatsApp (opcional)</Label>
                <Input
                  id="phone"
                  name="phone"
                  type="text"
                  className="tabular-nums"
                  placeholder="Ex: (12) 99999-9999"
                />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="email">E-mail profissional (opcional)</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="profissional@hospital.com"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
              2. Credenciais e Perfil de Acesso
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="password">Senha inicial</Label>
                <Input
                  id="password"
                  required
                  name="password"
                  type="password"
                  minLength={8}
                  placeholder="Mínimo 8 caracteres"
                />
              </div>
              <div>
                <Label htmlFor="role">Perfil de Acesso</Label>
                <input type="hidden" name="role" value={role} />
                <Select value={role} onValueChange={setRole} disabled={currentUserRole === "ADMIN"}>
                  <SelectTrigger id="role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CLINICAL">Enfermeiros</SelectItem>
                    {currentUserRole === "DEVELOPER" && (
                      <>
                        <SelectItem value="ADMIN">Administradores</SelectItem>
                        <SelectItem value="DEVELOPER">Desenvolvedores</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Alert variant="info">Senhas são armazenadas somente como hash Bcrypt no banco de dados.</Alert>

          {message && <Alert variant={message.ok ? "success" : "error"}>{message.text}</Alert>}

          <Button type="submit" disabled={saving} loading={saving} className="w-full" size="lg">
            {!saving && <UserPlus className="h-4 w-4" aria-hidden="true" />}
            {saving ? "Criando..." : "Criar usuário"}
          </Button>
        </form>
      </FormPanel>
      <UserList refreshTrigger={refreshTrigger} />
    </AppShell>
  );
}
