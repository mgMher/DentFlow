import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
    Box,
    Paper,
    Stack,
    SxProps,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TablePagination,
    TableRow,
    Theme,
    Typography,
    useMediaQuery,
    useTheme,
} from '@mui/material';
import { stickyActionsSx } from '../../utils/tableSx';

/** Where a column goes when a row is shown as a card on a phone. */
export type CardRole = 'title' | 'subtitle' | 'status' | 'field' | 'hidden';

export interface DataColumn<T> {
    key: string;
    label: React.ReactNode;
    render: (row: T) => React.ReactNode;
    align?: 'left' | 'right' | 'center';
    /** Keep the cell on one line (dates, phones, money). */
    nowrap?: boolean;
    width?: number | string;
    /** Card layout on phones; default `field` (label: value). */
    card?: CardRole;
    /** Hide the table column below this width (it stays on the card). */
    hideBelow?: 'md' | 'lg';
    cellSx?: SxProps<Theme>;
}

export interface DataTablePagination {
    count: number;
    page: number;
    rowsPerPage: number;
    onPageChange: (page: number) => void;
    onRowsPerPageChange?: (rowsPerPage: number) => void;
    rowsPerPageOptions?: number[];
}

export interface DataTableProps<T> {
    rows: T[];
    columns: DataColumn<T>[];
    rowKey: (row: T) => string;
    /** Buttons for a row: a sticky last column on wide screens, the card's footer on phones. */
    actions?: (row: T) => React.ReactNode;
    /** The whole row (or card) opens this page; Ctrl/⌘-click and middle-click open a new tab. */
    rowHref?: (row: T) => string | undefined;
    /** A click on the row when it is not a link (opens a dialog, a panel…). */
    onRowClick?: (row: T) => void;
    rowSx?: (row: T) => SxProps<Theme> | undefined;
    /** Extra rows under the body on wide screens (totals); shown under the cards on phones. */
    footer?: React.ReactNode;
    pagination?: DataTablePagination;
    size?: 'small' | 'medium';
    /** Wrap in a Paper (default) or render bare inside the caller's own card. */
    paper?: boolean;
    /** Force a layout; by default cards below 600px. */
    layout?: 'auto' | 'table' | 'cards';
    ariaLabel?: string;
    /** Phones: minimum width of the table before it scrolls sideways (wide screens only). */
    minWidth?: number;
}

const INTERACTIVE = 'a,button,input,select,textarea,label,[role="button"],[role="checkbox"],[role="menuitem"],[data-no-row-click]';

/** A click that came from a control inside the row, or that ended a text selection. */
function ignoreClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    const control = target.closest(INTERACTIVE);
    if (control && e.currentTarget !== control && e.currentTarget.contains(control)) return true;
    const sel = window.getSelection?.();
    return !!sel && sel.type === 'Range' && sel.toString().trim() !== '';
}

const visuallyHidden = {
    border: 0,
    clip: 'rect(0 0 0 0)',
    height: '1px',
    margin: '-1px',
    overflow: 'hidden',
    padding: 0,
    position: 'absolute',
    whiteSpace: 'nowrap',
    width: '1px',
} as const;

// Printouts carry no buttons.
const stickySx = { ...stickyActionsSx, displayPrint: 'none' } as const;

/**
 * F18: one list layout for the whole app. On wide screens a table whose
 * actions sit in a sticky last column (never scrolled out of view); below
 * 600px every row becomes a card with its title, status, key facts and the
 * actions underneath. Rows with `rowHref` open as a whole.
 */
function DataTable<T>({
    rows,
    columns,
    rowKey,
    actions,
    rowHref,
    onRowClick,
    rowSx,
    footer,
    pagination,
    size = 'medium',
    paper = true,
    layout = 'auto',
    ariaLabel,
    minWidth,
}: DataTableProps<T>) {
    const { t } = useTranslation();
    const theme = useTheme();
    const navigate = useNavigate();
    const phone = useMediaQuery(theme.breakpoints.down('sm'), { noSsr: true });
    const belowMd = useMediaQuery(theme.breakpoints.down('md'), { noSsr: true });
    const belowLg = useMediaQuery(theme.breakpoints.down('lg'), { noSsr: true });
    const cards = layout === 'cards' || (layout === 'auto' && phone);

    const clickable = !!rowHref || !!onRowClick;
    const open = (row: T, newTab: boolean) => {
        const href = rowHref?.(row);
        if (href) {
            if (newTab) window.open(href, '_blank', 'noopener');
            else navigate(href);
        } else onRowClick?.(row);
    };
    const rowProps = (row: T) =>
        clickable
            ? {
                  role: rowHref ? 'link' : 'button',
                  tabIndex: 0,
                  onClick: (e: React.MouseEvent) => {
                      if (ignoreClick(e)) return;
                      open(row, !!rowHref && (e.metaKey || e.ctrlKey));
                  },
                  onAuxClick: (e: React.MouseEvent) => {
                      if (e.button === 1 && rowHref && !ignoreClick(e)) open(row, true);
                  },
                  onKeyDown: (e: React.KeyboardEvent) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || (e.key === ' ' && !rowHref)) {
                          e.preventDefault();
                          open(row, false);
                      }
                  },
              }
            : {};

    const shown = columns.filter(
        (c) => !(c.hideBelow === 'md' && belowMd) && !(c.hideBelow === 'lg' && belowLg),
    );

    const pager = pagination && (
        <TablePagination
            component="div"
            count={pagination.count}
            page={pagination.page}
            onPageChange={(_e, p) => pagination.onPageChange(p)}
            rowsPerPage={pagination.rowsPerPage}
            onRowsPerPageChange={
                pagination.onRowsPerPageChange
                    ? (e) => pagination.onRowsPerPageChange!(parseInt(e.target.value, 10))
                    : undefined
            }
            rowsPerPageOptions={pagination.onRowsPerPageChange ? pagination.rowsPerPageOptions ?? [10, 20, 50, 100] : []}
            labelRowsPerPage={t('common.rowsPerPage')}
            labelDisplayedRows={({ from, to, count }) => t('common.displayedRows', { from, to, total: count })}
            sx={cards ? { '& .MuiTablePagination-selectLabel, & .MuiTablePagination-input': { display: 'none' } } : undefined}
        />
    );

    if (cards) {
        const title = columns.find((c) => c.card === 'title') ?? columns[0];
        const subtitle = columns.filter((c) => c.card === 'subtitle');
        const status = columns.filter((c) => c.card === 'status');
        const fields = columns.filter((c) => c !== title && (c.card ?? 'field') === 'field');
        return (
            <Box aria-label={ariaLabel}>
                <Stack spacing={1.5}>
                    {rows.map((row) => {
                        const acts = actions?.(row);
                        return (
                            <Paper
                                key={rowKey(row)}
                                variant="outlined"
                                data-testid="data-card"
                                {...rowProps(row)}
                                sx={[
                                    { p: 1.75, borderRadius: 2 },
                                    clickable && {
                                        cursor: 'pointer',
                                        '&:hover': { bgcolor: 'action.hover' },
                                        '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 1 },
                                    },
                                    ...(rowSx?.(row) ? [rowSx(row) as any] : []),
                                ]}
                            >
                                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                                    <Box sx={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{title.render(row)}</Box>
                                    {status.map((c) => (
                                        <Box key={c.key} sx={{ flexShrink: 0 }}>
                                            {c.render(row)}
                                        </Box>
                                    ))}
                                </Box>
                                {subtitle.map((c) => (
                                    <Typography key={c.key} variant="body2" color="text.secondary" component="div" sx={{ mt: 0.25 }}>
                                        {c.render(row)}
                                    </Typography>
                                ))}
                                {fields.length > 0 && (
                                    <Box
                                        component="dl"
                                        sx={{
                                            display: 'grid',
                                            gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)',
                                            columnGap: 1.5,
                                            rowGap: 0.5,
                                            m: 0,
                                            mt: 1,
                                        }}
                                    >
                                        {fields.map((c) => (
                                            <React.Fragment key={c.key}>
                                                <Typography component="dt" variant="caption" color="text.secondary" sx={{ pt: '2px' }}>
                                                    {c.label}
                                                </Typography>
                                                <Typography
                                                    component="dd"
                                                    variant="body2"
                                                    sx={{ m: 0, minWidth: 0, overflowWrap: c.nowrap ? 'normal' : 'anywhere', whiteSpace: c.nowrap ? 'nowrap' : undefined }}
                                                >
                                                    {c.render(row)}
                                                </Typography>
                                            </React.Fragment>
                                        ))}
                                    </Box>
                                )}
                                {acts && (
                                    <Box
                                        sx={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 0.5, mt: 1, displayPrint: 'none' }}
                                        data-no-row-click
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        {acts}
                                    </Box>
                                )}
                            </Paper>
                        );
                    })}
                </Stack>
                {footer && (
                    <Paper variant="outlined" sx={{ mt: 1.5, borderRadius: 2, overflowX: 'auto' }}>
                        <Table size="small">
                            <TableBody>{footer}</TableBody>
                        </Table>
                    </Paper>
                )}
                {pager}
            </Box>
        );
    }

    const table = (
        <>
            <TableContainer sx={{ overflowX: 'auto' }}>
                <Table size={size} aria-label={ariaLabel} sx={minWidth ? { minWidth } : undefined}>
                    <TableHead>
                        <TableRow>
                            {shown.map((c) => (
                                <TableCell key={c.key} align={c.align} sx={{ width: c.width, whiteSpace: c.nowrap ? 'nowrap' : undefined }}>
                                    {c.label}
                                </TableCell>
                            ))}
                            {actions && (
                                <TableCell align="right" sx={stickySx}>
                                    {/* Icons explain themselves; the header stays for screen readers only. */}
                                    <Box component="span" sx={visuallyHidden}>
                                        {t('common.actions')}
                                    </Box>
                                </TableCell>
                            )}
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {rows.map((row) => (
                            <TableRow
                                key={rowKey(row)}
                                hover
                                {...rowProps(row)}
                                sx={[
                                    clickable && {
                                        cursor: 'pointer',
                                        '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: -2 },
                                    },
                                    // The sticky cell is opaque; give it the row's hover tint too.
                                    { '&.MuiTableRow-hover:hover > .data-actions': { backgroundImage: `linear-gradient(${theme.palette.action.hover}, ${theme.palette.action.hover})` } },
                                    ...(rowSx?.(row) ? [rowSx(row) as any] : []),
                                ]}
                            >
                                {shown.map((c) => (
                                    <TableCell
                                        key={c.key}
                                        align={c.align}
                                        sx={[{ whiteSpace: c.nowrap ? 'nowrap' : undefined }, ...(c.cellSx ? [c.cellSx as any] : [])]}
                                    >
                                        {c.render(row)}
                                    </TableCell>
                                ))}
                                {actions && (
                                    <TableCell
                                        align="right"
                                        className="data-actions"
                                        sx={stickySx}
                                        data-no-row-click
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <Box sx={{ display: 'inline-flex', justifyContent: 'flex-end', alignItems: 'center', gap: 0.25 }}>
                                            {actions(row)}
                                        </Box>
                                    </TableCell>
                                )}
                            </TableRow>
                        ))}
                        {footer}
                    </TableBody>
                </Table>
            </TableContainer>
            {pager}
        </>
    );

    return paper ? <Paper>{table}</Paper> : table;
}

export default DataTable;
