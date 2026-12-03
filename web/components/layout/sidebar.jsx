import { cn } from "@/lib/utils";
import { SidebarContent } from "./sidebar-content";

export function Sidebar({ className, ...props }) {
  return (
    <aside
      className={cn(
        "hidden w-[256px] shrink-0 border-r border-[var(--dash-chrome-border)] bg-[var(--dash-chrome)] md:flex md:flex-col transition-colors duration-200",
        className
      )}
      {...props}
    >
      <SidebarContent />
    </aside>
  );
}
