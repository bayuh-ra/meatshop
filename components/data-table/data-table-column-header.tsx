'use client';

import type { Column } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A column title that sorts on click (ascending, descending, off). */
export function DataTableColumnHeader<TData, TValue>({ column, title, className }: { column: Column<TData, TValue>; title: string; className?: string }) {
  if (!column.getCanSort()) return <span className={className}>{title}</span>;
  const sorted = column.getIsSorted();
  const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      className={cn('-ml-1 inline-flex items-center gap-1 rounded px-1 py-0.5 uppercase hover:bg-[#ede5dc]', className)}
      aria-label={`Sort by ${title}`}
    >
      {title}
      <Icon className="size-3.5" aria-hidden />
    </button>
  );
}
