import React from 'react';
import { Card, CardContent, Typography, Box, useTheme } from '@mui/material';

interface StatCardProps {
    title: string;
    value: string | number;
    icon: React.ReactNode;
    color?: string;
    trend?: { value: number; label: string };
    /** A short line under the value, e.g. "3 overdue". */
    caption?: { text: string; color?: string };
}

const StatCard: React.FC<StatCardProps> = ({ title, value, icon, color, trend, caption }) => {
    const theme = useTheme();
    const bgColor = color || theme.palette.primary.main;

    return (
        <Card sx={{ height: '100%' }}>
            <CardContent sx={{ p: { xs: 2, sm: 3 }, '&:last-child': { pb: { xs: 2, sm: 3 } } }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <Box>
                        <Typography variant="body2" color="text.secondary" gutterBottom>
                            {title}
                        </Typography>
                        <Typography variant="h4" fontWeight={700} sx={{ fontSize: { xs: '1.5rem', sm: undefined } }}>
                            {value}
                        </Typography>
                        {caption && (
                            <Typography variant="caption" sx={{ color: caption.color ?? 'text.secondary', fontWeight: 600 }}>
                                {caption.text}
                            </Typography>
                        )}
                        {trend && (
                            <Typography
                                variant="caption"
                                sx={{ color: trend.value >= 0 ? 'success.main' : 'error.main', fontWeight: 600 }}
                            >
                                {trend.value >= 0 ? '+' : ''}{trend.value}% {trend.label}
                            </Typography>
                        )}
                    </Box>
                    <Box sx={{
                        width: { xs: 40, sm: 48 }, height: { xs: 40, sm: 48 }, borderRadius: 3, flexShrink: 0,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        backgroundColor: `${bgColor}14`, color: bgColor,
                    }}>
                        {icon}
                    </Box>
                </Box>
            </CardContent>
        </Card>
    );
};

export default StatCard;
