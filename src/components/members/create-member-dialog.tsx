"use client";

import React, { useState, useTransition } from "react";
import {
  UserPlus,
  Loader2,
  AlertCircle,
  User,
  Mail,
  CreditCard,
  Phone,
  Building,
  GraduationCap,
  X,
} from "lucide-react";
import { createMemberAction, type MemberActionResult } from "@/app/actions/members";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CreateMemberDialogProps {
  currentUserRole?: string;
}

export function CreateMemberDialog({ currentUserRole = "admin" }: CreateMemberDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [memberCode, setMemberCode] = useState("");
  const [role, setRole] = useState("student");
  const [status, setStatus] = useState("active");
  const [phone, setPhone] = useState("");
  const [department, setDepartment] = useState("");
  const [gradeClass, setGradeClass] = useState("");
  const [isPending, startTransition] = useTransition();
  const [state, setState] = useState<MemberActionResult | null>(null);

  const canAssignAdmin = currentUserRole === "admin";
  const isStudent = role === "student";

  const handleOpen = () => {
    setFullName("");
    setEmail("");
    setMemberCode("");
    setRole("student");
    setStatus("active");
    setPhone("");
    setDepartment("");
    setGradeClass("");
    setState(null);
    setIsOpen(true);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending) return;
    setState(null);

    const formData = new FormData();
    formData.set("fullName", fullName.trim());
    formData.set("email", email.trim());
    formData.set("memberCode", memberCode.trim());
    formData.set("role", role);
    formData.set("status", status);
    formData.set("phone", phone.trim());
    formData.set("department", department.trim());
    formData.set("gradeClass", isStudent ? gradeClass.trim() : "");

    startTransition(async () => {
      const res = await createMemberAction(null, formData);
      if (res?.error || res?.fieldErrors) {
        setState(res);
      } else {
        setIsOpen(false);
      }
    });
  };

  return (
    <>
      <Button
        type="button"
        size="sm"
        onClick={handleOpen}
        className="gap-1.5 shadow-xs"
      >
        <UserPlus className="size-3.5" />
        <span>Add Member</span>
      </Button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-member-title"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-zinc-950/65 backdrop-blur-xs transition-opacity"
            onClick={() => !isPending && setIsOpen(false)}
            aria-hidden="true"
          />

          {/* Dialog Card */}
          <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between border-b border-zinc-100 pb-3.5 dark:border-zinc-800">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="flex size-7 items-center justify-center rounded-lg bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900">
                    <UserPlus className="size-3.5" />
                  </div>
                  <h3 id="create-member-title" className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                    Add New Member
                  </h3>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Register a student, staff member, or librarian with appropriate borrowing privileges.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isPending && setIsOpen(false)}
                aria-label="Close dialog"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {state?.error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <AlertCircle className="size-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                  <span>{state.error}</span>
                </div>
              )}

              {/* Section 1: Essential Information */}
              <div className="space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Essential Information
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="member-fullName" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="absolute left-2.5 top-2.5 size-4 text-zinc-400" />
                    <Input
                      id="member-fullName"
                      name="fullName"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Aarav Shrestha"
                      disabled={isPending}
                      required
                      className="pl-8 text-xs"
                    />
                  </div>
                  {state?.fieldErrors?.fullName && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{state.fieldErrors.fullName[0]}</p>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="member-email" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-2.5 top-2.5 size-4 text-zinc-400" />
                      <Input
                        id="member-email"
                        name="email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@school.edu"
                        disabled={isPending}
                        required
                        className="pl-8 text-xs"
                      />
                    </div>
                    {state?.fieldErrors?.email && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{state.fieldErrors.email[0]}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="member-phone" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Phone Number <span className="text-[10px] font-normal text-zinc-400">(optional)</span>
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-2.5 top-2.5 size-4 text-zinc-400" />
                      <Input
                        id="member-phone"
                        name="phone"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+977-98XXXXXXXX"
                        disabled={isPending}
                        className="pl-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Role, Academic Details & Access */}
              <div className="space-y-3 border-t border-zinc-100 pt-3.5 dark:border-zinc-800">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Role &amp; Account Access
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="member-role" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Member Role <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="member-role"
                      name="role"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      disabled={isPending}
                      className="h-9 w-full rounded-md border border-zinc-300 bg-white px-3 text-xs text-zinc-800 shadow-xs focus:border-zinc-950 focus:outline-none cursor-pointer dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:focus:border-zinc-400"
                    >
                      <option value="student">Student (3 Loans / 14 Days)</option>
                      <option value="staff">Staff / Faculty (10 Loans / 30 Days)</option>
                      <option value="librarian">Librarian (Desk Access)</option>
                      {canAssignAdmin && <option value="admin">Administrator (Full Access)</option>}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="member-status" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Account Status
                    </label>
                    <select
                      id="member-status"
                      name="status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      disabled={isPending}
                      className="h-9 w-full rounded-md border border-zinc-300 bg-white px-3 text-xs text-zinc-800 shadow-xs focus:border-zinc-950 focus:outline-none cursor-pointer dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:focus:border-zinc-400"
                    >
                      <option value="active">Active (Borrowing Enabled)</option>
                      <option value="suspended">Suspended (Borrowing Blocked)</option>
                      <option value="inactive">Inactive (Archived)</option>
                    </select>
                  </div>
                </div>

                {/* Role-aware profile fields + optional member code */}
                <div className="grid gap-3 sm:grid-cols-2">
                  {isStudent ? (
                    <div className="space-y-1.5">
                      <label htmlFor="member-gradeClass" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Grade / Class <span className="text-[10px] font-normal text-zinc-400">(optional)</span>
                      </label>
                      <div className="relative">
                        <GraduationCap className="absolute left-2.5 top-2.5 size-4 text-zinc-400" />
                        <Input
                          id="member-gradeClass"
                          name="gradeClass"
                          value={gradeClass}
                          onChange={(e) => setGradeClass(e.target.value)}
                          placeholder="e.g. Grade 11 - Science"
                          disabled={isPending}
                          className="pl-8 text-xs"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label htmlFor="member-department" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Department / Faculty <span className="text-[10px] font-normal text-zinc-400">(optional)</span>
                      </label>
                      <div className="relative">
                        <Building className="absolute left-2.5 top-2.5 size-4 text-zinc-400" />
                        <Input
                          id="member-department"
                          name="department"
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          placeholder="e.g. Faculty of Science"
                          disabled={isPending}
                          className="pl-8 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="member-memberCode" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Member Code
                      </label>
                      <span className="text-[10px] text-zinc-400">Auto if blank</span>
                    </div>
                    <div className="relative">
                      <CreditCard className="absolute left-2.5 top-2.5 size-4 text-zinc-400" />
                      <Input
                        id="member-memberCode"
                        name="memberCode"
                        value={memberCode}
                        onChange={(e) => setMemberCode(e.target.value.toUpperCase())}
                        placeholder="e.g. STU-2026-001"
                        disabled={isPending}
                        className="pl-8 font-mono text-xs"
                      />
                    </div>
                    {state?.fieldErrors?.memberCode && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{state.fieldErrors.memberCode[0]}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsOpen(false)}
                  disabled={isPending}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isPending} className="gap-1.5">
                  {isPending ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>Registering...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="size-3.5" />
                      <span>Register Member</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
