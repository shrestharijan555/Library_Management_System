"use client";

import React, { useState, useTransition } from "react";
import { Trash2, AlertTriangle, Loader2 } from "lucide-react";
import { deleteMemberAction } from "@/app/actions/members";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";

interface DeleteMemberDialogProps {
  memberId: string;
  memberName: string; // fullName of the member
  memberCode?: string;
  isSelf?: boolean;
  variant?: "icon" | "button"; // default "icon"
}

export function DeleteMemberDialog({
  memberId,
  memberName,
  memberCode: _memberCode,
  isSelf: _isSelf,
  variant = "icon",
}: DeleteMemberDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const router = useRouter();

  // Guard: never attempt delete if memberId is missing
  const handleDelete = () => {
    if (!memberId) return;
    setErrorMessage(null);
    startTransition(async () => {
      const result = await deleteMemberAction(memberId);
      if (result?.error) {
        setErrorMessage(result.error);
      } else {
        setIsOpen(false);
        router.refresh();
      }
    });
  };

  // Render nothing if required data is missing (should not happen in normal flow)
  if (!memberId || !memberName) {
    return null;
  }

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={() => {
            setErrorMessage(null);
            setIsOpen(true);
          }}
          aria-label={`Delete ${memberName}`}
          title="Delete Member"
          className="flex size-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-rose-400 dark:hover:border-rose-800 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 cursor-pointer"
        >
          <Trash2 className="size-3" />
        </button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setErrorMessage(null);
            setIsOpen(true);
          }}
          className="gap-1.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200"
        >
          <Trash2 className="size-3.5" />
          <span>Delete Member</span>
        </Button>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-member-dialog-title"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-zinc-950/60 backdrop-blur-xs transition-opacity animate-in fade-in"
            onClick={() => !isPending && setIsOpen(false)}
            aria-hidden="true"
          />

          {/* Dialog Modal */}
          <div className="relative w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-2xl animate-in zoom-in-95 duration-150 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start gap-4">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                <AlertTriangle className="size-5" />
              </div>
              <div className="space-y-1">
                <h3 id="delete-member-dialog-title" className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  Delete Member
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Are you sure you want to delete <strong className="text-zinc-900 dark:text-zinc-100">{memberName}</strong>? This action cannot be undone and will remove the member&apos;s access while preserving historical records.
                </p>
              </div>
            </div>

            {errorMessage && (
              <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {errorMessage}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isPending}
                onClick={handleDelete}
                className="gap-1.5"
              >
                {isPending ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="size-3.5" />
                    <span>Confirm Delete</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
