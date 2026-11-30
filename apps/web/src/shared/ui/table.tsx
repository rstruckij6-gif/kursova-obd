import type { ReactNode } from "react";

export interface TableColumn { label: string; numeric?: boolean; hidden?: boolean }
export interface TableRow { key: string | number; cells: ReactNode[] }
export function Table({ label, columns, rows, rowHeader = true }: { label: string; columns: TableColumn[]; rows: TableRow[]; rowHeader?: boolean }) {
  return (
    <div className="table" role="region" aria-label={label} tabIndex={0}>
      <table role="table" aria-label={label}>
        <thead role="rowgroup"><tr role="row">{columns.map((column, index) => <th key={index} role="columnheader" scope="col" className={column.numeric ? "num" : undefined}>{column.hidden ? <span className="sr">{column.label}</span> : column.label}</th>)}</tr></thead>
        <tbody role="rowgroup">{rows.map((row) => <tr key={row.key} role="row">{row.cells.map((cell, index) => {
          const column = columns[index], className = column?.numeric ? "num" : undefined, title = column?.hidden ? undefined : column?.label;
          return rowHeader && index === 0 ? <th key={index} role="rowheader" scope="row" className={className}>{cell}</th> : <td key={index} role="cell" className={className} data-label={title}><div>{cell}</div></td>;
        })}</tr>)}</tbody>
      </table>
    </div>
  );
}
