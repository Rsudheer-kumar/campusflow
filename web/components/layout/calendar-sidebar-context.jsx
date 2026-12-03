"use client";
import { createContext, useContext } from "react";

export const CalendarSidebarContext = createContext(null);
export const useCalendarSidebar = () => useContext(CalendarSidebarContext);
