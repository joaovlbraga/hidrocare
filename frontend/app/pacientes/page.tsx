"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  UserRoundPlus,
  Info,
  UserX,
  AlertTriangle,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { AppShell } from "@/components/app-shell";
import { FormPanel } from "@/components/form-panel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";

const patientSchema = z.object({
  medical_record: z.string().min(1, "Prontuário é obrigatório").max(60, "Prontuário excede 60 caracteres"),
  uti: z.enum(["UTI 1", "UTI 2"], { required_error: "Unidade UTI é obrigatória" }),
  bed: z.string().min(1, "Leito é obrigatório").max(50, "Leito excede 50 caracteres"),
  health_insurance: z.string().min(1, "Convênio é obrigatório").max(100, "Convênio excede 100 caracteres"),
  full_name: z.string().min(3, "Nome completo deve ter pelo menos 3 caracteres").max(150, "Nome excede 150 caracteres"),
  birth_date: z.string().min(1, "Data de nascimento é obrigatória"),
});

type PatientFormData = z.infer<typeof patientSchema>;

type Patient = {
  id: number;
  full_name: string;
  uti?: string;
  bed: string;
  medical_record: string;
  health_insurance?: string;
  is_admitted: boolean;
  is_active: boolean;
  is_buffer?: boolean;
};

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

export default function PatientsPage() {
  const [patients, setPatients] = useState<Patient[] | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [archivingId, setArchivingId] = useState<number | null>(null);
  const [confirmPatient, setConfirmPatient] = useState<Patient | null>(null);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [unitFilter, setUnitFilter] = useState<"ALL" | "UTI 1" | "UTI 2">("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors },
  } = useForm<PatientFormData>({
    resolver: zodResolver(patientSchema),
    defaultValues: {
      uti: "UTI 1",
      health_insurance: "SUS",
    },
  });

  const {
    register: registerEdit,
    handleSubmit: handleEditSubmit,
    control: controlEdit,
    reset: resetEdit,
    watch: watchEdit,
    formState: { errors: editErrors },
  } = useForm<PatientFormData>({
    resolver: zodResolver(patientSchema),
  });

  const selectedUti = watch("uti");
  const occupiedBedsCreate =
    patients?.filter((p) => !p.is_buffer && (p.uti || "UTI 1") === selectedUti).map((p) => p.bed) || [];

  const selectedEditUti = watchEdit("uti");
  const occupiedBedsEdit =
    patients
      ?.filter((p) => !p.is_buffer && (p.uti || "UTI 1") === selectedEditUti && p.id !== editingPatient?.id)
      .map((p) => p.bed) || [];

  const openEditModal = (patient: Patient) => {
    resetEdit({
      full_name: patient.full_name,
      medical_record: patient.medical_record,
      uti: (patient.uti as "UTI 1" | "UTI 2") || "UTI 1",
      bed: patient.bed,
      health_insurance: patient.health_insurance || "SUS",
      birth_date: new Date().toISOString().split("T")[0],
    });
    setEditingPatient(patient);
  };

  const onEditSubmit = async (data: PatientFormData) => {
    if (!editingPatient) return;
    setSaving(true);
    setMessage(null);
    try {
      await apiFetch(`/patients/${editingPatient.id}`, { method: "PATCH", body: JSON.stringify(data) });
      setMessage({ text: "Dados do paciente atualizados com sucesso.", ok: true });
      setEditingPatient(null);
      await loadPatients();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Erro ao atualizar paciente", ok: false });
    } finally {
      setSaving(false);
    }
  };

  async function loadPatients() {
    try {
      const list: Patient[] = await apiFetch("/patients");
      setPatients(list);
    } catch {
      setPatients([]);
    }
  }

  useEffect(() => {
    loadPatients();
  }, []);

  async function onSubmit(data: PatientFormData) {
    setMessage(null);
    setSaving(true);
    try {
      await apiFetch("/patients", { method: "POST", body: JSON.stringify(data) });
      reset({ uti: "UTI 1", health_insurance: "SUS", medical_record: "", bed: "", full_name: "", birth_date: "" });
      setMessage({ text: "Paciente cadastrado (ou readmitido) com sucesso.", ok: true });
      await loadPatients();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Erro ao cadastrar paciente";
      setMessage({ text: msg, ok: false });
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive() {
    if (!confirmPatient) return;
    const id = confirmPatient.id;
    setArchivingId(id);
    setMessage(null);
    try {
      await apiFetch(`/patients/${id}/archive`, { method: "PATCH" });
      setPatients((prev) => (prev ? prev.filter((p) => p.id !== id) : []));
      setMessage({ text: "Paciente removido com sucesso (dados mantidos para auditoria).", ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Erro ao remover paciente", ok: false });
    } finally {
      setArchivingId(null);
      setConfirmPatient(null);
    }
  }

  const visiblePatients = (patients ?? []).filter((p) => {
    if (unitFilter !== "ALL" && (p.uti || "UTI 1") !== unitFilter) return false;
    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    return (
      p.full_name.toLowerCase().includes(term) ||
      p.medical_record.toLowerCase().includes(term) ||
      p.bed.toLowerCase().includes(term) ||
      (p.uti || "UTI 1").toLowerCase().includes(term)
    );
  });

  const totalFiltered = visiblePatients.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedPatients = visiblePatients.slice(startIndex, startIndex + pageSize);
  const displayStart = totalFiltered === 0 ? 0 : startIndex + 1;
  const displayEnd = Math.min(startIndex + pageSize, totalFiltered);
  const isFiltered = searchTerm.trim().length > 0 || unitFilter !== "ALL";

  useEffect(() => {
    setCurrentPage(1);
  }, [unitFilter, searchTerm, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const asideContent = (
    <Card className="border-slate-200/85 bg-white shadow-card">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-hospital-50 text-hospital-700 ring-1 ring-inset ring-hospital-200/70">
            <Info className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <CardTitle className="text-sm font-semibold text-slate-950">Regras de Cadastro</CardTitle>
            <CardDescription className="text-xs">Acompanhamento de leitos ativos</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-xs text-slate-600 leading-relaxed pt-2 border-t border-slate-100">
        <p>O número do prontuário é o identificador clínico do paciente no sistema.</p>
        <p>
          Selecione a unidade de terapia intensiva (<strong className="text-slate-800">UTI 1</strong> ou{" "}
          <strong className="text-slate-800">UTI 2</strong>) e o número/código do leito (ex.: 01, 02, A1, Isolamento).
        </p>
        <p>
          O convênio registra a cobertura assistencial do paciente (ex.: SUS, Bradesco, Unimed, etc.).
        </p>
        <p>
          A remoção de paciente opera via <strong className="text-slate-800">Soft Delete</strong>: o paciente é retirado
          da lista ativa do painel assistencial, mas todo o histórico de balanço hídrico é preservado para auditoria.
        </p>
      </CardContent>
    </Card>
  );

  return (
    <AppShell>
      <div className="space-y-8">
        <FormPanel
          title="Cadastrar paciente"
          description="Cadastre o paciente, sua unidade UTI e o leito para permitir o monitoramento e o registro hídrico assistencial."
          aside={asideContent}
        >
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="space-y-4 pb-5 border-b border-slate-100">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                1. Leito e Identificação Hospitalar
              </h2>
              <div className="grid gap-4 sm:grid-cols-4">
                <div>
                  <Label htmlFor="medical_record">Prontuário</Label>
                  <Input
                    id="medical_record"
                    {...register("medical_record")}
                    className="font-mono tabular-nums"
                    placeholder="Ex.: PR-89234"
                  />
                  {errors.medical_record && (
                    <p className="mt-1 text-xs text-status-critical-fg">{errors.medical_record.message}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="uti">Unidade UTI</Label>
                  <Controller
                    control={control}
                    name="uti"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="uti" className="text-sm">
                          <SelectValue placeholder="Selecione a UTI" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="UTI 1">UTI 1</SelectItem>
                          <SelectItem value="UTI 2">UTI 2</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.uti && <p className="mt-1 text-xs text-status-critical-fg">{errors.uti.message}</p>}
                </div>
                <div>
                  <Label htmlFor="bed">Leito</Label>
                  <Controller
                    control={control}
                    name="bed"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger id="bed" className="text-sm font-mono tabular-nums">
                          <SelectValue placeholder="Leito" />
                        </SelectTrigger>
                        <SelectContent>
                          {Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, "0")).map((b) => (
                            <SelectItem key={b} value={b} disabled={occupiedBedsCreate.includes(b)}>
                              {b} {occupiedBedsCreate.includes(b) ? "(Ocupado)" : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.bed && <p className="mt-1 text-xs text-status-critical-fg">{errors.bed.message}</p>}
                </div>
                <div>
                  <Label htmlFor="health_insurance">Convênio</Label>
                  <Input
                    id="health_insurance"
                    {...register("health_insurance")}
                    placeholder="Ex.: SUS, Unimed..."
                  />
                  {errors.health_insurance && (
                    <p className="mt-1 text-xs text-status-critical-fg">{errors.health_insurance.message}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                2. Dados Pessoais
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Label htmlFor="full_name">Nome completo</Label>
                  <Input
                    id="full_name"
                    {...register("full_name")}
                    placeholder="Ex: Maria da Silva Souza"
                  />
                  {errors.full_name && (
                    <p className="mt-1 text-xs text-status-critical-fg">{errors.full_name.message}</p>
                  )}
                </div>

                <div>
                  <Label htmlFor="birth_date">Data de nascimento</Label>
                  <Input id="birth_date" type="date" {...register("birth_date")} className="tabular-nums" />
                  {errors.birth_date && (
                    <p className="mt-1 text-xs text-status-critical-fg">{errors.birth_date.message}</p>
                  )}
                </div>
              </div>
            </div>

            {message && <Alert variant={message.ok ? "success" : "error"}>{message.text}</Alert>}

            <Button type="submit" disabled={saving} loading={saving} className="w-full" size="lg">
              {!saving && <UserRoundPlus className="h-4 w-4" aria-hidden="true" />}
              {saving ? "Salvando..." : "Cadastrar paciente"}
            </Button>
          </form>
        </FormPanel>

        {/* Active Patients Section — Symmetric Paginated Clinical Table */}
        <Card className="border-slate-200/85 bg-white shadow-card overflow-hidden">
          <CardHeader className="pb-4 border-b border-slate-100">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex items-center gap-2.5">
                  <CardTitle className="text-base font-semibold text-slate-950">
                    Pacientes em Leito Ativo
                  </CardTitle>
                  {patients !== null && (
                    <Badge variant="info" className="font-mono tabular-nums whitespace-nowrap">
                      {isFiltered ? `${totalFiltered} de ${patients.length}` : patients.length}
                    </Badge>
                  )}
                </div>
                <CardDescription className="text-xs text-slate-500 mt-0.5">
                  Lista dos pacientes atualmente internados e disponíveis para balanço hídrico
                </CardDescription>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative w-full sm:w-64 md:w-72">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    type="text"
                    aria-label="Buscar pacientes"
                    placeholder="Buscar paciente, prontuário ou leito..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="h-9 pl-9 pr-8 text-xs bg-white"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      aria-label="Limpar busca"
                      onClick={() => setSearchTerm("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div
                  role="tablist"
                  aria-label="Filtrar pacientes por unidade"
                  className="inline-flex items-center self-start sm:self-auto rounded-lg bg-slate-100/90 p-1 border border-slate-200/80 text-xs shrink-0"
                >
                  {(["ALL", "UTI 1", "UTI 2"] as const).map((tab) => {
                    const active = unitFilter === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setUnitFilter(tab)}
                        className={`rounded-md px-2.5 py-1 font-medium transition-all ${
                          active
                            ? "bg-white text-hospital-900 shadow-sm ring-1 ring-slate-200/80 font-semibold"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {tab === "ALL" ? "Todas" : tab}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {patients === null ? (
              <div className="p-5 space-y-2.5">
                <Skeleton className="h-11 w-full rounded-lg" />
                <Skeleton className="h-11 w-full rounded-lg" />
                <Skeleton className="h-11 w-full rounded-lg" />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-canvas/80 border-b border-slate-200/85 text-[11px] font-semibold uppercase tracking-[0.07em] text-slate-500">
                      <tr>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[160px] whitespace-nowrap">
                          Leito
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold">
                          Paciente
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[130px] whitespace-nowrap">
                          Prontuário
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[130px] whitespace-nowrap">
                          Convênio
                        </th>
                        <th scope="col" className="py-2.5 px-4 font-semibold w-[175px] text-right whitespace-nowrap">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedPatients.map((patient) => (
                        <tr key={patient.id} className="hover:bg-canvas/65 transition-colors">
                          <td className="py-2.5 px-4 align-middle w-[160px] whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-200/80">
                                {patient.uti || "UTI 1"}
                              </span>
                              <span className="inline-flex items-center rounded-md bg-hospital-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-hospital-800 ring-1 ring-inset ring-hospital-200/80 tabular-nums">
                                LEITO {patient.bed}
                              </span>
                            </div>
                          </td>

                          <td className="py-2.5 px-4 align-middle min-w-[180px]">
                            <p className="font-medium text-slate-900 truncate">{patient.full_name}</p>
                          </td>

                          <td className="py-2.5 px-4 align-middle w-[130px] whitespace-nowrap font-mono text-xs text-slate-600 tabular-nums">
                            {patient.medical_record}
                          </td>

                          <td className="py-2.5 px-4 align-middle w-[130px] whitespace-nowrap">
                            <Badge variant="neutral" className="text-[11px] py-0.5 px-2 font-medium whitespace-nowrap">
                              {patient.health_insurance || "SUS"}
                            </Badge>
                          </td>

                          <td className="py-2.5 px-4 align-middle w-[175px] text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openEditModal(patient)}
                                className="h-8 px-2.5 gap-1 text-xs font-medium text-slate-700"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Editar
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label="Dar alta / Remover"
                                onClick={() => setConfirmPatient(patient)}
                                className="h-8 px-2.5 gap-1 text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50"
                              >
                                <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                Dar alta
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {paginatedPatients.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                            {isFiltered
                              ? "Nenhum paciente encontrado para os filtros aplicados."
                              : "Nenhum paciente ativo no momento."}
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
                      ? "Mostrando 0 de 0 pacientes"
                      : `Mostrando ${displayStart}–${displayEnd} de ${totalFiltered} ${totalFiltered === 1 ? "paciente" : "pacientes"}`}
                  </p>

                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 whitespace-nowrap">Por página</span>
                      <Select
                        value={String(pageSize)}
                        onValueChange={(value) => setPageSize(Number(value))}
                      >
                        <SelectTrigger aria-label="Pacientes por página" className="h-8 w-[72px] bg-white text-xs">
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
                      <span className="px-2 text-slate-600 font-mono tabular-nums whitespace-nowrap">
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
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Confirmation Modal */}
      {confirmPatient && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-archive-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4 border border-slate-200/90 animate-fade-in">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-status-warning-bg text-status-warning-fg ring-1 ring-inset ring-status-warning-border">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 id="confirm-archive-title" className="text-lg font-semibold text-slate-950">
                Confirmar Remoção de Paciente
              </h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tem certeza que deseja dar alta / remover o paciente{" "}
              <strong className="text-slate-950">{confirmPatient.full_name}</strong> ({confirmPatient.uti || "UTI 1"} —
              Leito <span className="font-mono tabular-nums">{confirmPatient.bed}</span>, Prontuário{" "}
              <span className="font-mono tabular-nums">{confirmPatient.medical_record}</span>)?
            </p>
            <Alert variant="info">
              O paciente será arquivado do painel ativo (Soft Delete). Todo o histórico de balanço hídrico permanece
              intacto no banco de dados.
            </Alert>
            <div className="flex justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmPatient(null)}
                disabled={archivingId !== null}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleArchive}
                loading={archivingId !== null}
                disabled={archivingId !== null}
              >
                Confirmar Remoção
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      <Dialog open={!!editingPatient} onOpenChange={(open) => !open && setEditingPatient(null)}>
        <DialogContent className="sm:max-w-xl rounded-xl border-slate-200/90">
          <DialogHeader>
            <DialogTitle>Editar Paciente — {editingPatient?.full_name}</DialogTitle>
            <DialogDescription>
              Atualize a identificação, unidade UTI ou alocação de leito do paciente.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit(onEditSubmit)} className="space-y-4 pt-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="edit_medical_record">Prontuário</Label>
                <Input
                  id="edit_medical_record"
                  {...registerEdit("medical_record")}
                  className="font-mono tabular-nums"
                />
                {editErrors.medical_record && (
                  <p className="mt-1 text-xs text-status-critical-fg">{editErrors.medical_record.message}</p>
                )}
              </div>
              <div>
                <Label htmlFor="edit_health_insurance">Convênio</Label>
                <Input id="edit_health_insurance" {...registerEdit("health_insurance")} />
                {editErrors.health_insurance && (
                  <p className="mt-1 text-xs text-status-critical-fg">{editErrors.health_insurance.message}</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="edit_uti">Unidade UTI</Label>
                <Controller
                  control={controlEdit}
                  name="uti"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="edit_uti">
                        <SelectValue placeholder="Selecione a UTI" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="UTI 1">UTI 1</SelectItem>
                        <SelectItem value="UTI 2">UTI 2</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
                {editErrors.uti && <p className="mt-1 text-xs text-status-critical-fg">{editErrors.uti.message}</p>}
              </div>
              <div>
                <Label htmlFor="edit_bed">Leito</Label>
                <Controller
                  control={controlEdit}
                  name="bed"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="edit_bed" className="font-mono tabular-nums">
                        <SelectValue placeholder="Leito" />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 10 }, (_, i) => String(i + 1).padStart(2, "0")).map((b) => (
                          <SelectItem key={b} value={b} disabled={occupiedBedsEdit.includes(b)}>
                            {b} {occupiedBedsEdit.includes(b) ? "(Ocupado)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                {editErrors.bed && <p className="mt-1 text-xs text-status-critical-fg">{editErrors.bed.message}</p>}
              </div>
            </div>

            <div>
              <Label htmlFor="edit_full_name">Nome completo</Label>
              <Input id="edit_full_name" {...registerEdit("full_name")} />
              {editErrors.full_name && (
                <p className="mt-1 text-xs text-status-critical-fg">{editErrors.full_name.message}</p>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" size="sm" onClick={() => setEditingPatient(null)} disabled={saving}>
                Cancelar
              </Button>
              <Button type="submit" size="sm" loading={saving} disabled={saving}>
                Salvar Alterações
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
