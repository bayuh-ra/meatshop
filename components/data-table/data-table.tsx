'use client';

import { type Table as TanstackTable, flexRender } from '@tanstack/react-table';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { DataTablePagination } from './data-table-pagination';

/**
 * The list table every admin screen uses. Build `table` with useDataTableClient
 * (hooks/use-data-table-client.ts); pass a search box or filters as `toolbar`.
 */
export function DataTable<TData>({
  table,
  toolbar,
  emptyText = 'No results.',
  className,
  onRowClick,
}: {
  table: TanstackTable<TData>;
  toolbar?: React.ReactNode;
  emptyText?: string;
  className?: string;
  onRowClick?: (row: TData) => void;
}) {
  const columnCount = table.getVisibleLeafColumns().length;

  return (
    <div className={cn('flex flex-col overflow-hidden rounded-lg border border-[#e8ddd4] bg-white', className)}>
      {toolbar && <div className="border-b border-[#efe7df] p-3">{toolbar}</div>}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader className="bg-[#f5f1ec]">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id} colSpan={header.colSpan} className="text-xs uppercase tracking-wide text-[#5b4f4b]">
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className={cn(onRowClick && 'cursor-pointer hover:bg-[#faf7f4]')}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columnCount} className="h-24 text-center text-[#5b4f4b]">
                  {emptyText}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="border-t border-[#efe7df] p-3">
        <DataTablePagination table={table} />
      </div>
    </div>
  );
}
