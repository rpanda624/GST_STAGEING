'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Fade,
  FormControl,
  IconButton,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { apiFetch } from '@/lib/api';

interface OrganizationRow {
  id: number;
  name: string;
  short_name: string;
  logo_url: string | null;
  is_active: boolean;
}

interface UserRow {
  id: number;
  organization_id: number;
  zid: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  is_active: boolean;
  organization?: { id: number; name: string };
}

type UserForm = {
  organization_id: string;
  zid: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  is_active: boolean;
  password: string;
  password_confirmation: string;
};

const emptyUserForm: UserForm = {
  organization_id: '',
  zid: '',
  name: '',
  email: '',
  role: 'user',
  is_active: true,
  password: '',
  password_confirmation: '',
};

async function responseMessage(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => ({}));
  if (response.ok) return '';
  if (body.errors) {
    const firstError = Object.values(body.errors as Record<string, string[]>).flat()[0];
    if (firstError) return firstError;
  }
  return body.message || fallback;
}

export default function UserManagementPage() {
  const [tab, setTab] = useState<'users' | 'organizations'>('users');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [userDialogOpen, setUserDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [userForm, setUserForm] = useState<UserForm>(emptyUserForm);
  const [organizationDialogOpen, setOrganizationDialogOpen] = useState(false);
  const [editingOrganization, setEditingOrganization] = useState<OrganizationRow | null>(null);
  const [organizationName, setOrganizationName] = useState('');
  const [organizationShortName, setOrganizationShortName] = useState('');
  const [organizationLogo, setOrganizationLogo] = useState<File | null>(null);
  const [organizationLogoPreview, setOrganizationLogoPreview] = useState('');
  const [organizationActive, setOrganizationActive] = useState(true);

  useEffect(() => {
    return () => {
      if (organizationLogoPreview.startsWith('blob:')) URL.revokeObjectURL(organizationLogoPreview);
    };
  }, [organizationLogoPreview]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [organizationResponse, userResponse] = await Promise.all([
        apiFetch('/api/admin/organizations'),
        apiFetch('/api/admin/users'),
      ]);
      const organizationBody = await organizationResponse.json();
      const userBody = await userResponse.json();
      if (!organizationResponse.ok) throw new Error(organizationBody.message || 'Could not load organizations.');
      if (!userResponse.ok) throw new Error(userBody.message || 'Could not load users.');
      setOrganizations(organizationBody.data || []);
      setUsers(userBody.data || []);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load administration data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openNewUser = () => {
    setEditingUser(null);
    setUserForm({ ...emptyUserForm, organization_id: organizations[0] ? String(organizations[0].id) : '' });
    setUserDialogOpen(true);
  };

  const openEditUser = (user: UserRow) => {
    setEditingUser(user);
    setUserForm({
      organization_id: String(user.organization_id),
      zid: user.zid,
      name: user.name,
      email: user.email,
      role: user.role,
      is_active: user.is_active,
      password: '',
      password_confirmation: '',
    });
    setUserDialogOpen(true);
  };

  const saveUser = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const payload: Record<string, string | boolean | number> = {
      ...userForm,
      organization_id: Number(userForm.organization_id),
    };
    if (editingUser && !userForm.password) {
      delete payload.password;
      delete payload.password_confirmation;
    }
    try {
      const response = await apiFetch(
        editingUser ? `/api/admin/users/${editingUser.id}` : '/api/admin/users',
        { method: editingUser ? 'PUT' : 'POST', body: JSON.stringify(payload) }
      );
      const message = await responseMessage(response, 'Could not save the user.');
      if (message) throw new Error(message);
      setUserDialogOpen(false);
      setNotice(editingUser ? 'User updated.' : 'User created.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save the user.');
    }
  };

  const deleteUser = async (user: UserRow) => {
    if (!window.confirm(`Delete ${user.name} (${user.zid})?`)) return;
    setError('');
    try {
      const response = await apiFetch(`/api/admin/users/${user.id}`, { method: 'DELETE' });
      const message = await responseMessage(response, 'Could not delete the user.');
      if (message) throw new Error(message);
      setNotice('User deleted.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not delete the user.');
    }
  };

  const openNewOrganization = () => {
    setEditingOrganization(null);
    setOrganizationName('');
    setOrganizationShortName('');
    setOrganizationLogo(null);
    setOrganizationLogoPreview('');
    setOrganizationActive(true);
    setOrganizationDialogOpen(true);
  };

  const openEditOrganization = (organization: OrganizationRow) => {
    setEditingOrganization(organization);
    setOrganizationName(organization.name);
    setOrganizationShortName(organization.short_name);
    setOrganizationLogo(null);
    setOrganizationLogoPreview(organization.logo_url || '');
    setOrganizationActive(organization.is_active);
    setOrganizationDialogOpen(true);
  };

  const saveOrganization = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      const formData = new FormData();
      formData.append('name', organizationName);
      formData.append('short_name', organizationShortName);
      if (editingOrganization) {
        formData.append('_method', 'PUT');
        formData.append('is_active', organizationActive ? '1' : '0');
      }
      if (organizationLogo) formData.append('logo', organizationLogo);

      const response = await apiFetch(
        editingOrganization ? `/api/admin/organizations/${editingOrganization.id}` : '/api/admin/organizations',
        {
          method: 'POST',
          body: formData,
        }
      );
      const message = await responseMessage(response, 'Could not save the organization.');
      if (message) throw new Error(message);
      setOrganizationDialogOpen(false);
      setNotice(editingOrganization ? 'Organization updated.' : 'Organization created.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save the organization.');
    }
  };

  const deleteOrganization = async (organization: OrganizationRow) => {
    if (!window.confirm(`Delete organization "${organization.name}"?`)) return;
    setError('');
    try {
      const response = await apiFetch(`/api/admin/organizations/${organization.id}`, { method: 'DELETE' });
      const message = await responseMessage(response, 'Could not delete the organization.');
      if (message) throw new Error(message);
      setNotice('Organization deleted.');
      await loadData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not delete the organization.');
    }
  };

  return (
    <Box sx={{ display: 'flex', flex: 1, minHeight: 0, width: '100%', px: { xs: 1, sm: 1.5 }, pt: 0, pb: 0 }}>
      <Fade in timeout={260} style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <Card sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <CardHeader
            title="Admin Settings"
            subheader="Manage users and organization access"
            action={
              <Button
                variant="contained"
                startIcon={<i className="ri-add-line" />}
                onClick={tab === 'users' ? openNewUser : openNewOrganization}
                disabled={tab === 'users' && organizations.length === 0}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
              >
                {tab === 'users' ? 'Add user' : 'Add organization'}
              </Button>
            }
            sx={{
              flexWrap: 'wrap',
              gap: 2,
              '& .MuiCardHeader-action': { margin: 0, alignSelf: 'center' },
            }}
          />
          <Divider />
          <Stack sx={{ px: { xs: 1.5, sm: 2.5 }, pt: 1, flexShrink: 0 }}>
            <Tabs
              value={tab}
              onChange={(_, value: 'users' | 'organizations') => setTab(value)}
              variant="scrollable"
              sx={{
                minHeight: 48,
                '& .MuiTabs-indicator': { height: 3, borderRadius: '3px 3px 0 0' },
                '& .MuiTab-root': { minHeight: 48, px: 2, textTransform: 'none', fontWeight: 600 },
              }}
            >
              <Tab value="users" label="Users" icon={<i className="ri-group-line" />} iconPosition="start" />
              <Tab value="organizations" label="Organizations" icon={<i className="ri-building-4-line" />} iconPosition="start" />
            </Tabs>
          </Stack>
          <Divider />
          <CardContent sx={{ p: 0, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {error && <Alert severity="error" sx={{ m: 2, mb: 0 }} onClose={() => setError('')}>{error}</Alert>}
            {loading ? (
              <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="center" sx={{ flex: 1, minHeight: 220 }}>
                <CircularProgress size={22} />
                <Typography variant="body2" color="text.secondary">Loading administration data…</Typography>
              </Stack>
            ) : tab === 'users' ? (
              <TableContainer sx={{ flex: 1, minHeight: 0 }}>
                <Table stickyHeader sx={{ minWidth: 850 }}>
              <TableHead>
                <TableRow sx={{
                  '& .MuiTableCell-root': {
                    backgroundColor: 'background.default',
                    color: 'text.secondary',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 0.65,
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                  },
                }}>
                  <TableCell>User ID</TableCell><TableCell>Name</TableCell><TableCell>Email</TableCell>
                  <TableCell>Organization</TableCell><TableCell>Role</TableCell><TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {users.map(user => (
                  <TableRow key={user.id} hover sx={{ '& .MuiTableCell-root': { py: 1.5 } }}>
                    <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{user.zid}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1.25} alignItems="center">
                        <Avatar sx={{ width: 34, height: 34, bgcolor: 'action.hover', color: 'primary.main', fontSize: 13, fontWeight: 700 }}>
                          {user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}
                        </Avatar>
                        <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{user.name}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{user.email}</TableCell>
                    <TableCell>{user.organization?.name || '—'}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={user.role === 'admin' ? 'Admin' : 'User'}
                        color={user.role === 'admin' ? 'primary' : 'default'}
                        variant={user.role === 'admin' ? 'filled' : 'outlined'}
                        sx={{ minWidth: 64, fontWeight: 600, textTransform: 'capitalize' }}
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={user.is_active ? 'Active' : 'Disabled'}
                        color={user.is_active ? 'success' : 'default'}
                        variant="outlined"
                        sx={{ minWidth: 76, fontWeight: 600 }}
                      />
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title="Edit user">
                        <IconButton size="small" onClick={() => openEditUser(user)} sx={{ color: 'text.secondary', '&:hover': { color: 'primary.main', bgcolor: 'action.hover' } }}>
                          <i className="ri-edit-line" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete user">
                        <IconButton size="small" color="error" onClick={() => void deleteUser(user)}>
                          <i className="ri-delete-bin-line" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
                {users.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 6 }}>
                      <Stack alignItems="center" spacing={1}>
                        <i className="ri-user-add-line" style={{ fontSize: 28, color: 'var(--mui-palette-primary-main)' }} />
                        <Typography fontWeight={600}>No users yet</Typography>
                        <Typography variant="body2" color="text.secondary">Add a user to grant access to an organization.</Typography>
                      </Stack>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <TableContainer sx={{ flex: 1, minHeight: 0 }}>
                <Table stickyHeader sx={{ minWidth: 540 }}>
              <TableHead>
                <TableRow sx={{
                  '& .MuiTableCell-root': {
                    backgroundColor: 'background.default',
                    color: 'text.secondary',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 0.65,
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                  },
                }}>
                  <TableCell>Organization</TableCell><TableCell>Status</TableCell><TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {organizations.map(organization => (
                  <TableRow key={organization.id} hover sx={{ '& .MuiTableCell-root': { py: 1.75 } }}>
                    <TableCell>
                      <Stack direction="row" spacing={1.25} alignItems="center">
                        <Avatar variant="rounded" sx={{ width: 36, height: 36, bgcolor: 'action.hover', color: 'primary.main' }}>
                          <i className="ri-building-4-line" />
                        </Avatar>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{organization.name}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={organization.is_active ? 'Active' : 'Disabled'}
                        color={organization.is_active ? 'success' : 'default'}
                        variant="outlined"
                        sx={{ minWidth: 76, fontWeight: 600 }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Edit organization">
                        <IconButton size="small" onClick={() => openEditOrganization(organization)} sx={{ color: 'text.secondary', '&:hover': { color: 'primary.main', bgcolor: 'action.hover' } }}>
                          <i className="ri-edit-line" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete organization">
                        <IconButton size="small" color="error" onClick={() => void deleteOrganization(organization)}>
                          <i className="ri-delete-bin-line" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
                {organizations.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} align="center" sx={{ py: 6 }}>
                      <Stack alignItems="center" spacing={1}>
                        <i className="ri-building-line" style={{ fontSize: 28, color: 'var(--mui-palette-primary-main)' }} />
                        <Typography fontWeight={600}>No organizations found</Typography>
                        <Typography variant="body2" color="text.secondary">Create an organization to start managing access.</Typography>
                      </Stack>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
                </Table>
              </TableContainer>
            )}
          </CardContent>
        </Card>
      </Fade>

      <Dialog
        open={userDialogOpen}
        onClose={() => setUserDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        PaperProps={{ sx: { borderRadius: 3, boxShadow: '0 20px 60px rgba(37, 20, 70, 0.18)' } }}
      >
        <Box component="form" onSubmit={saveUser}>
          <DialogTitle sx={{ fontWeight: 700, pb: 0.5 }}>{editingUser ? 'Edit user' : 'Create user'}</DialogTitle>
          <DialogContent sx={{ display: 'grid', gap: 2, pt: '16px !important' }}>
            <TextField select label="Organization" value={userForm.organization_id} onChange={event => setUserForm({ ...userForm, organization_id: event.target.value })} required>
              {organizations.filter(organization => organization.is_active || String(organization.id) === userForm.organization_id).map(organization => (
                <MenuItem key={organization.id} value={String(organization.id)}>{organization.name}</MenuItem>
              ))}
            </TextField>
            <TextField label="User ID" value={userForm.zid} onChange={event => setUserForm({ ...userForm, zid: event.target.value })} required />
            <TextField label="Full name" value={userForm.name} onChange={event => setUserForm({ ...userForm, name: event.target.value })} required />
            <TextField label="Email" type="email" value={userForm.email} onChange={event => setUserForm({ ...userForm, email: event.target.value })} required />
            <TextField select label="Role" value={userForm.role} onChange={event => setUserForm({ ...userForm, role: event.target.value as UserForm['role'] })}>
              <MenuItem value="user">User — view organization payments</MenuItem>
              <MenuItem value="admin">Admin — manage all organizations and payments</MenuItem>
            </TextField>
            {editingUser && (
              <FormControl>
                <Select
                  value={userForm.is_active ? 'active' : 'disabled'}
                  onChange={event => setUserForm({ ...userForm, is_active: event.target.value === 'active' })}
                  inputProps={{ 'aria-label': 'Account status' }}
                >
                  <MenuItem value="active">Active</MenuItem>
                  <MenuItem value="disabled">Disabled</MenuItem>
                </Select>
              </FormControl>
            )}
            <TextField
              label={editingUser ? 'New password (optional)' : 'Password'}
              type="password"
              value={userForm.password}
              onChange={event => setUserForm({ ...userForm, password: event.target.value })}
              helperText="At least 8 characters, including uppercase, lowercase, a number, and a symbol."
              inputProps={{ minLength: 8, pattern: '(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,}' }}
              required={!editingUser}
              autoComplete="new-password"
            />
            <TextField
              label="Confirm password"
              type="password"
              value={userForm.password_confirmation}
              onChange={event => setUserForm({ ...userForm, password_confirmation: event.target.value })}
              required={!editingUser || Boolean(userForm.password)}
              autoComplete="new-password"
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
            <Button onClick={() => setUserDialogOpen(false)} sx={{ borderRadius: 2, textTransform: 'none' }}>Cancel</Button>
            <Button type="submit" variant="contained" sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
              {editingUser ? 'Save changes' : 'Create user'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Dialog
        open={organizationDialogOpen}
        onClose={() => setOrganizationDialogOpen(false)}
        fullWidth
        maxWidth="xs"
        PaperProps={{ sx: { borderRadius: 3, boxShadow: '0 20px 60px rgba(37, 20, 70, 0.18)' } }}
      >
        <Box component="form" onSubmit={saveOrganization}>
          <DialogTitle sx={{ fontWeight: 700, pb: 0.5 }}>{editingOrganization ? 'Edit organization' : 'Create organization'}</DialogTitle>
          <DialogContent sx={{ display: 'grid', gap: 2, pt: '16px !important' }}>
            <TextField label="Organization name" value={organizationName} onChange={event => setOrganizationName(event.target.value)} required autoFocus />
            <TextField
              label="Short name"
              value={organizationShortName}
              onChange={event => setOrganizationShortName(event.target.value.toUpperCase())}
              inputProps={{ maxLength: 20 }}
              helperText="Shown beside the logo in the login page and menu."
            />
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Button component="label" variant="outlined" sx={{ borderRadius: 2, textTransform: 'none' }}>
                {organizationLogoPreview ? 'Change logo' : 'Upload logo'}
                <input
                  hidden
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={event => {
                    const file = event.target.files?.[0] || null;
                    setOrganizationLogo(file);
                    setOrganizationLogoPreview(file ? URL.createObjectURL(file) : editingOrganization?.logo_url || '');
                  }}
                />
              </Button>
              {organizationLogoPreview && (
                <Avatar src={organizationLogoPreview} alt="Organization logo preview" variant="rounded" sx={{ width: 42, height: 42 }} />
              )}
              <Typography variant="caption" color="text.secondary">PNG, JPG, or WebP (max 2 MB)</Typography>
            </Stack>
            {editingOrganization && (
              <FormControl>
                <Select value={organizationActive ? 'active' : 'disabled'} onChange={event => setOrganizationActive(event.target.value === 'active')} inputProps={{ 'aria-label': 'Organization status' }}>
                  <MenuItem value="active">Active</MenuItem>
                  <MenuItem value="disabled">Disabled</MenuItem>
                </Select>
              </FormControl>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
            <Button onClick={() => setOrganizationDialogOpen(false)} sx={{ borderRadius: 2, textTransform: 'none' }}>Cancel</Button>
            <Button type="submit" variant="contained" sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>Save</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <Snackbar open={Boolean(notice)} autoHideDuration={3500} onClose={() => setNotice('')}>
        <Alert severity="success" variant="filled" onClose={() => setNotice('')}>{notice}</Alert>
      </Snackbar>
    </Box>
  );
}
