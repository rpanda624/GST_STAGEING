'use client';

import React from 'react';
import { Box, Card, Skeleton } from '@mui/material';

const SKELETON_COL_WIDTHS = [76, 136, 190, 230, 205, 230, 175, 255, 145, 145];
const SKELETON_ROWS = Array.from({ length: 14 }, (_, idx) => idx);

const SKELETON_BG = 'rgb(var(--mui-mainColorChannels-light, 46 38 61) / 0.11)';

export function TableSkeleton() {
  return (
    <Card
      sx={{
        overflow: 'hidden',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
      }}
    >
      {/* Header strip matching 48px table header */}
      <Box
        sx={{
          flexShrink: 0,
          height: '48px',
          display: 'flex',
          alignItems: 'center',
          backgroundColor: 'var(--mui-palette-customColors-tableHeaderBg, #f6f7fb)',
          paddingInline: '20px',
          gap: '24px',
          overflow: 'hidden',
        }}
      >
        {SKELETON_COL_WIDTHS.map((width, idx) => (
          <Skeleton
            key={idx}
            variant="rounded"
            animation="wave"
            width={Math.max(48, Math.round(width * 0.55))}
            height={14}
            sx={{ flexShrink: 0, borderRadius: '4px', bgcolor: SKELETON_BG }}
          />
        ))}
      </Box>

      {/* Body rows matching 50px row height */}
      <Box sx={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {SKELETON_ROWS.map(rowIdx => (
          <Box
            key={rowIdx}
            sx={{
              height: '50px',
              display: 'flex',
              alignItems: 'center',
              paddingInline: '20px',
              gap: '24px',
              borderBottom:
                rowIdx < SKELETON_ROWS.length - 1
                  ? '1px solid var(--mui-palette-divider)'
                  : 'none',
            }}
          >
            {SKELETON_COL_WIDTHS.map((width, colIdx) => {
              if (colIdx === 6) {
                return (
                  <Box
                    key={colIdx}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      width: Math.round(width * 0.65),
                      flexShrink: 0,
                    }}
                  >
                    <Skeleton
                      variant="circular"
                      animation="wave"
                      width={22}
                      height={22}
                      sx={{ bgcolor: SKELETON_BG }}
                    />
                    <Skeleton
                      variant="rounded"
                      animation="wave"
                      width={74}
                      height={14}
                      sx={{ bgcolor: SKELETON_BG }}
                    />
                  </Box>
                );
              }
              const barWidth =
                colIdx === 0
                  ? 26
                  : colIdx === 1
                    ? 64
                    : Math.round(width * (rowIdx % 2 === 0 ? 0.66 : 0.54));
              return (
                <Skeleton
                  key={colIdx}
                  variant="rounded"
                  animation="wave"
                  width={barWidth}
                  height={15}
                  sx={{ flexShrink: 0, borderRadius: '4px', bgcolor: SKELETON_BG }}
                />
              );
            })}
          </Box>
        ))}
      </Box>

      {/* Bottom 39px pagination strip matching aligned footer */}
      <Box
        sx={{
          flexShrink: 0,
          marginTop: 'auto',
          height: '39px',
          minHeight: '39px',
          maxHeight: '39px',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingInline: '16px',
          borderTop: '1px solid var(--mui-palette-divider)',
          backgroundColor: 'var(--mui-palette-background-paper)',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Skeleton variant="circular" animation="wave" width={20} height={20} sx={{ bgcolor: SKELETON_BG }} />
          <Skeleton variant="circular" animation="wave" width={20} height={20} sx={{ bgcolor: SKELETON_BG }} />
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <Skeleton variant="rounded" animation="wave" width={110} height={16} sx={{ bgcolor: SKELETON_BG }} />
          <Skeleton variant="rounded" animation="wave" width={72} height={16} sx={{ bgcolor: SKELETON_BG }} />
          <Skeleton variant="circular" animation="wave" width={20} height={20} sx={{ bgcolor: SKELETON_BG }} />
          <Skeleton variant="circular" animation="wave" width={20} height={20} sx={{ bgcolor: SKELETON_BG }} />
        </Box>
      </Box>
    </Card>
  );
}
