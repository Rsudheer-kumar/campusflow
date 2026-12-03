import { cn } from "@/lib/utils";
import { SidebarContent } from "./sidebar-content";

export function Sidebar({ open = true, onClose, className, ...props }) {
  return (
    <aside
      aria-hidden={!open}
      className={cn(
        "hidden shrink-0 overflow-hidden bg-[var(--dash-chrome)] md:flex md:flex-col transition-[width,colors] duration-200 ease-out",
        open ? "w-[256px] border-r border-[var(--dash-chrome-border)]" : "w-0 border-r-0",
        className
      )}
      {...props}
    >
      <div className="h-full w-[256px]">
        <SidebarContent onCloseDesktop={onClose} />
      </div>
    </aside>
  );
}
