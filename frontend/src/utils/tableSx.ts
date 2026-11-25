import type { Theme } from '@mui/material/styles';
import type { SystemStyleObject } from '@mui/system';

/**
 * F18: row actions sit in a sticky last column, so they never scroll out of
 * view when a table scrolls sideways on a narrow screen. Put it on the header
 * cell and on every body cell of the actions column. A plain style object (a
 * valid `sx` value) so it can be spread: `sx={{ ...stickyActionsSx, displayPrint: 'none' }}`.
 */
export const stickyActionsSx: SystemStyleObject<Theme> = {
    position: 'sticky',
    right: 0,
    zIndex: 1,
    bgcolor: 'background.paper',
    boxShadow: (theme) => `-8px 0 8px -8px ${theme.palette.mode === 'dark' ? 'rgba(0,0,0,.6)' : 'rgba(0,0,0,.18)'}`,
    whiteSpace: 'nowrap',
    width: '1%',
};
