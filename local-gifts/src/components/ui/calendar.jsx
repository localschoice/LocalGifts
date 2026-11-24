"use client"

import * as React from "react"
import { DayPicker } from "react-day-picker"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * shadcn Calendar (react-day-picker v10), styled with the app's theme tokens. The day cell carries the
 * selected/today/outside/disabled modifier classes, the inner button gets the look.
 */
function Calendar({ className, classNames, showOutsideDays = true, ...props }) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-1", className)}
      classNames={{
        root: "w-fit",
        months: "relative flex flex-col gap-4",
        month: "flex w-full flex-col gap-3",
        month_caption: "flex h-9 items-center justify-center px-9",
        caption_label: "text-sm font-semibold text-foreground",
        nav: "absolute inset-x-0 top-0 flex h-9 items-center justify-between",
        button_previous: "inline-flex size-9 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40",
        button_next: "inline-flex size-9 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40",
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday: "flex size-10 items-center justify-center text-xs font-medium uppercase text-muted-foreground",
        week: "mt-1 flex w-full",
        day: "group/day relative flex size-10 items-center justify-center p-0 text-center text-sm",
        day_button: "inline-flex size-10 items-center justify-center rounded-full text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group-data-[selected=true]/day:bg-primary group-data-[selected=true]/day:text-primary-foreground group-data-[selected=true]/day:hover:bg-primary",
        today: "[&>button]:ring-1 [&>button]:ring-primary/50",
        outside: "text-muted-foreground opacity-50",
        disabled: "pointer-events-none opacity-30",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: c, ...rest }) =>
          orientation === "left" ? (
            <ChevronLeft className={cn("size-4", c)} {...rest} />
          ) : (
            <ChevronRight className={cn("size-4", c)} {...rest} />
          ),
      }}
      {...props}
    />
  )
}

export { Calendar }
