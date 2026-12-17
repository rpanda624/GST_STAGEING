import { Box, Skeleton } from '@mui/material';

export default function PayoutsLoading() {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, p: 1 }}>
      <Skeleton variant="rounded" height={42} width={320} />
      <Skeleton variant="rounded" height={100} />
      <Skeleton variant="rounded" height={340} />
    </Box>
  );
}
