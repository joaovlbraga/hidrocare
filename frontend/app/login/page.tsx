"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Activity, ShieldCheck, Droplets, LockKeyhole, User, HeartPulse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";

const loginSchema = z.object({
  username: z.string().min(3, "Informe seu usuário"),
  password: z.string().min(8, "A senha deve ter ao menos 8 caracteres"),
});

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const parsed = loginSchema.safeParse({ username: form.get("username"), password: form.get("password") });
    if (!parsed.success) return setError(parsed.error.issues[0].message);

    setLoading(true);
    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) throw new Error("Usuário ou senha inválidos");
      const { access_token } = await response.json();
      sessionStorage.setItem("access_token", access_token);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 bg-canvas">
      {/* Left Architectural Clinical Brand Panel */}
      <section
        aria-label="Apresentação institucional HidroCare"
        className="relative overflow-hidden bg-hospital-950 text-white lg:col-span-6 xl:col-span-7 flex flex-col justify-between px-8 py-10 sm:px-12 lg:px-16 lg:py-14"
      >
        {/* Subtle Clinical Geometric Grid & Ambient Depth */}
        <div className="pointer-events-none absolute inset-0 clinical-grid-bg opacity-80" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-hospital-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-sky-500/10 blur-3xl"
          aria-hidden="true"
        />

        {/* Top Lockup */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 ring-1 ring-inset ring-white/20 backdrop-blur-sm">
              <Droplets className="h-5 w-5 text-sky-300" aria-hidden="true" />
            </span>
            <div>
              <p className="text-lg font-bold tracking-tight text-white leading-tight">HidroCare</p>
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-hospital-200/90">
                UTI • Balanço Hídrico
              </p>
            </div>
          </div>

          <span className="hidden sm:inline-flex items-center gap-2 rounded-full bg-white/5 px-3 py-1 text-xs font-medium text-hospital-200 ring-1 ring-inset ring-white/15">
            <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
            Sistema Assistencial
          </span>
        </div>

        {/* Center Clinical Positioning */}
        <div className="relative z-10 my-10 lg:my-0 max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sky-300/90">
            Monitoramento de Terapia Intensiva
          </p>
          <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-[34px] lg:leading-[1.18]">
            Precisão clínica no controle de balanço hídrico em UTI.
          </h2>
          <p className="mt-4 text-sm sm:text-[15px] leading-relaxed text-hospital-200/90">
            Registro rigoroso de entradas e saídas hídricas por leito, classificação contínua de estabilidade e visibilidade panorâmica para decisões seguras durante todo o plantão.
          </p>

          {/* Restrained Clinical Pillars */}
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4">
              <div className="flex items-center gap-2 text-sky-300">
                <HeartPulse className="h-4 w-4" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider">Ronda por Leito</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-hospital-200/85">
                Acompanhamento consolidado das unidades UTI 1 e UTI 2 com alertas de saldo em tempo real.
              </p>
            </div>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4">
              <div className="flex items-center gap-2 text-emerald-300">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider">Trilha Auditável</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-hospital-200/85">
                Autenticação institucional com controle de perfil e histórico preservado por paciente.
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Assurance Specs */}
        <div className="relative z-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/10 pt-5 text-xs text-hospital-200/80">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Acesso restrito a profissionais autorizados</span>
          </div>
          <div className="flex items-center gap-2">
            <Activity className="h-3.5 w-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span>Criptografia Bcrypt &amp; sessão JWT</span>
          </div>
        </div>
      </section>

      {/* Right High-Contrast Authentication Gateway */}
      <section
        aria-label="Autenticação"
        className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center items-center px-6 py-12 sm:px-10"
      >
        <div className="w-full max-w-[410px] rounded-2xl border border-slate-200/85 bg-white p-7 sm:p-9 shadow-card">
          <div className="mb-7">
            <div className="inline-flex items-center gap-2 rounded-full bg-hospital-50 px-2.5 py-1 text-[11px] font-semibold text-hospital-800 ring-1 ring-inset ring-hospital-200/70 mb-3">
              <LockKeyhole className="h-3 w-3 text-hospital-700" aria-hidden="true" />
              Acesso Institucional
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">Entrar no sistema</h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Informe suas credenciais de acesso profissional para continuar.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-5" noValidate>
            <div>
              <Label htmlFor="username">Usuário</Label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="username"
                  required
                  name="username"
                  type="text"
                  autoComplete="username"
                  aria-invalid={error ? true : undefined}
                  className="pl-9 h-11"
                  placeholder="usuario.hospital"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="password">Senha</Label>
              <div className="relative">
                <LockKeyhole
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="password"
                  required
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  aria-invalid={error ? true : undefined}
                  className="pl-9 h-11"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {error && (
              <Alert variant="error" role="alert">
                {error}
              </Alert>
            )}

            <Button type="submit" size="lg" className="w-full mt-1" loading={loading}>
              {!loading && <LockKeyhole className="h-4 w-4" aria-hidden="true" />}
              {loading ? "Entrando..." : "Entrar"}
            </Button>
          </form>

          <p className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
            Problemas com sua credencial? Contate a coordenação de TI ou administração da UTI.
          </p>
        </div>
      </section>
    </main>
  );
}
