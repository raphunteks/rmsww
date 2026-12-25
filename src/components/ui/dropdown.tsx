"use client";
import * as React from "react";
import { DropdownMenu as DM } from "radix-ui";
import { cn } from "@/lib/utils";

export const Dropdown = DM.Root;
export const DropdownTrigger = DM.Trigger;

export function DropdownContent({ className, ...props }: React.ComponentProps<typeof DM.Content>) {
  return (
    <DM.Portal>
      <DM.Content
        sideOffset={6}
        align="end"
        className={cn(
          "z-50 min-w-48 rounded-md border border-border bg-surface p-1 shadow-[0_12px_32px_-12px_rgba(10,20,35,0.35)] data-[state=open]:animate-in data-[state=open]:fade-in-0",
          className,
        )}
        {...props}
      />
    </DM.Portal>
  );
}

export function DropdownItem({ className, tone, ...props }: React.ComponentProps<typeof DM.Item> & { tone?: "danger" }) {
  return (
    <DM.Item
      className={cn(
        "flex min-h-10 cursor-pointer items-center gap-2 rounded-sm px-2.5 text-sm outline-none select-none data-[highlighted]:bg-surface-2 data-[disabled]:opacity-50 [&_svg]:size-4",
        tone === "danger" && "text-danger",
        className,
      )}
      {...props}
    />
  );
}

export const DropdownSeparator = () => <DM.Separator className="my-1 h-px bg-border" />;
export const DropdownLabel = ({ children }: { children: React.ReactNode }) => (
  <DM.Label className="px-2.5 py-1.5 text-xs text-muted">{children}</DM.Label>
);
