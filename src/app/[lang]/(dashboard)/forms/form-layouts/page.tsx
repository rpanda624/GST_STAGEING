'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Divider,
  Fade,
  Grid2 as Grid,
  InputAdornment,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { useLeads } from '@/context/LeadsContext';
import { SERVICE_TYPE_OPTIONS, type PaymentMethod } from '@/data/tableData';
import {
  COUNTRY_OPTIONS,
  CircularCountryFlag,
  PayPalIcon,
  StripeIcon,
  type CountryName,
} from '@/components/icons/PaymentAndFlagIcons';

function getTodayFormatted(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export default function FormLayoutsAddLeadPage() {
  const router = useRouter();
  const { leads, addLead, startNavigation } = useLeads();

  useEffect(() => {
    router.prefetch('/payment-details');
  }, [router]);

  const [leadId, setLeadId] = useState('');
  const [clientName, setClientName] = useState('');
  const [email, setEmail] = useState('');
  const [clientNameGateway, setClientNameGateway] = useState('');
  const [emailGateway, setEmailGateway] = useState('');
  const [country, setCountry] = useState<CountryName | ''>('');
  const [address, setAddress] = useState('');
  const [amountProcessed, setAmountProcessed] = useState('');
  const [amountReceived, setAmountReceived] = useState('');
  const [receivedDate, setReceivedDate] = useState('');
  const [scheduleDate, setScheduleDate] = useState('');
  const [reflectDate, setReflectDate] = useState('');
  const [creditedAtBank, setCreditedAtBank] = useState('');
  const [transferDate, setTransferDate] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ clientName?: string; email?: string }>({});

  const handleReset = () => {
    setLeadId('');
    setClientName('');
    setEmail('');
    setClientNameGateway('');
    setEmailGateway('');
    setCountry('');
    setAddress('');
    setAmountProcessed('');
    setAmountReceived('');
    setReceivedDate('');
    setScheduleDate('');
    setReflectDate('');
    setCreditedAtBank('');
    setTransferDate('');
    setServiceType('');
    setInvoiceNo('');
    setInvoiceDate('');
    setPaymentMethod('');
    setSubmitError(null);
    setErrors({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const nextErrors: { clientName?: string; email?: string } = {};
    if (!clientName.trim()) nextErrors.clientName = 'Client Name is required';
    if (!email.trim()) nextErrors.email = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const existingIds = new Set(leads.map(item => item.leadId).filter(Boolean));
    let resolvedLeadId = leadId.trim();
    if (!resolvedLeadId) {
      let candidate = '';
      for (let attempt = 0; attempt < 200; attempt++) {
        candidate = `KP${String(Math.floor(1 + Math.random() * 9999)).padStart(4, '0')}`;
        if (!existingIds.has(candidate)) break;
      }
      resolvedLeadId = candidate;
    } else if (existingIds.has(resolvedLeadId)) {
      setSubmitError(`Lead ID "${resolvedLeadId}" already exists. Leave blank to auto-generate.`);
      return;
    }

    const resolvedReceivedDate = receivedDate.trim() || getTodayFormatted(0);
    const resolvedInvoiceDate =
      invoiceDate.trim() || `${resolvedReceivedDate}/${String(leads.length + 1).padStart(3, '0')}`;
    const dateParts = resolvedReceivedDate.match(/^(\d{2})-(\d{2})/);
    const now = new Date();
    const invDay = dateParts ? dateParts[1] : String(now.getDate()).padStart(2, '0');
    const invMonth = dateParts ? dateParts[2] : String(now.getMonth() + 1).padStart(2, '0');
    const nextInvNo = `${resolvedLeadId}/${invDay}/${invMonth}`;

    setSubmitting(true);
    setSubmitError(null);
    setErrors({});
    try {
      await addLead({
        leadId: resolvedLeadId,
        clientName: clientName.trim(),
        email: email.trim(),
        clientNameGateway: clientNameGateway.trim() || `${clientName.trim()} Corp`,
        emailGateway: emailGateway.trim() || email.trim(),
        country: country || 'United States',
        address: address.trim() || '500 Market St, San Francisco, CA',
        amountProcessed: Number(amountProcessed) || 0,
        amountReceived: Number(amountReceived) || 0,
        receivedDate: resolvedReceivedDate,
        scheduleDate: scheduleDate.trim() || getTodayFormatted(1),
        reflectDate: reflectDate.trim() || getTodayFormatted(2),
        creditedAtBank: Number(creditedAtBank) || 0,
        transferDate: transferDate.trim() || getTodayFormatted(3),
        serviceType: serviceType.trim() || 'Digital Marketing',
        invoiceNo: invoiceNo.trim() || nextInvNo,
        invoiceDate: resolvedInvoiceDate,
        paymentMethod: paymentMethod || 'Stripe',
      });
      startNavigation('/payment-details');
      router.push('/payment-details');
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Could not save the payment record.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Fade in timeout={280}>
      <Grid container spacing={6}>
        <Grid size={{ xs: 12 }}>
          <Card>
            <CardHeader
              title="New Subscription"
              subheader="Create a new client payment record"
              action={
                <Button
                  component={Link}
                  href="/payment-details"
                  variant="outlined"
                  color="secondary"
                  size="small"
                  disabled={submitting}
                  startIcon={<i className="ri-arrow-left-line" />}
                >
                  Back to Payment Details
                </Button>
              }
              sx={{
                flexWrap: 'wrap',
                gap: 2,
                '& .MuiCardHeader-action': {
                  margin: 0,
                  alignSelf: 'center',
                },
              }}
            />
            <Divider />

            <form onSubmit={handleSubmit} noValidate>
              <CardContent>
                <Grid container spacing={5}>
                  <Grid size={{ xs: 12 }}>
                    <Typography variant="body2" fontWeight={600} color="text.primary">
                      1. Client &amp; Gateway Details
                    </Typography>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Lead ID"
                      placeholder="Auto (e.g. KP0001)"
                      value={leadId}
                      onChange={e => setLeadId(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-hashtag" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Client Name"
                      placeholder="John Doe"
                      required
                      value={clientName}
                      error={Boolean(errors.clientName)}
                      helperText={errors.clientName}
                      onChange={e => {
                        setClientName(e.target.value);
                        if (errors.clientName)
                          setErrors(prev => ({ ...prev, clientName: undefined }));
                      }}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-user-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Email"
                      type="email"
                      placeholder="john.doe@example.com"
                      required
                      value={email}
                      error={Boolean(errors.email)}
                      helperText={errors.email}
                      onChange={e => {
                        setEmail(e.target.value);
                        if (errors.email) setErrors(prev => ({ ...prev, email: undefined }));
                      }}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-mail-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      label="Client Name (Gateway)"
                      placeholder="John Doe LLC"
                      value={clientNameGateway}
                      onChange={e => setClientNameGateway(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-building-2-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      label="Email (Gateway)"
                      type="email"
                      placeholder="billing@johndoe.com"
                      value={emailGateway}
                      onChange={e => setEmailGateway(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-mail-check-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      select
                      fullWidth
                      label="Country (Gateway)"
                      value={country}
                      onChange={e => setCountry(e.target.value as CountryName | '')}
                      slotProps={{
                        inputLabel: { shrink: true },
                        select: { displayEmpty: true },
                      }}
                    >
                      <MenuItem value="" disabled>
                        Select country
                      </MenuItem>
                      {COUNTRY_OPTIONS.map(c => (
                        <MenuItem key={c} value={c}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <CircularCountryFlag country={c} size={20} />
                            <span>{c}</span>
                          </Box>
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      label="Address (Gateway)"
                      placeholder="42 Baker Street, London"
                      value={address}
                      onChange={e => setAddress(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-map-pin-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Divider sx={{ my: 1 }} />
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Typography variant="body2" fontWeight={600} color="text.primary">
                      2. Payment &amp; Transfer Details
                    </Typography>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Amount Processed"
                      type="number"
                      placeholder="0.00"
                      value={amountProcessed}
                      onChange={e => setAmountProcessed(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-money-dollar-circle-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Amount Received"
                      type="number"
                      placeholder="0.00"
                      value={amountReceived}
                      onChange={e => setAmountReceived(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-wallet-3-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      select
                      fullWidth
                      label="Payment Method"
                      value={paymentMethod}
                      onChange={e => setPaymentMethod(e.target.value as PaymentMethod | '')}
                      slotProps={{
                        inputLabel: { shrink: true },
                        select: { displayEmpty: true },
                      }}
                    >
                      <MenuItem value="" disabled>
                        Select payment method
                      </MenuItem>
                      <MenuItem value="Stripe">
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <StripeIcon size={20} />
                          <span>Stripe</span>
                        </Box>
                      </MenuItem>
                      <MenuItem value="PayPal">
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <PayPalIcon size={20} />
                          <span>PayPal</span>
                        </Box>
                      </MenuItem>
                    </TextField>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Payment Received Date"
                      placeholder="DD-MM-YYYY"
                      value={receivedDate}
                      onChange={e => setReceivedDate(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-calendar-check-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Payment Schedule Date"
                      placeholder="DD-MM-YYYY"
                      value={scheduleDate}
                      onChange={e => setScheduleDate(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-calendar-schedule-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Payment Reflect Date"
                      placeholder="DD-MM-YYYY"
                      value={reflectDate}
                      onChange={e => setReflectDate(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-calendar-2-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Credited at Bank (INR)"
                      type="number"
                      placeholder="1227101.25"
                      value={creditedAtBank}
                      onChange={e => setCreditedAtBank(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <Box component="span" sx={{ fontWeight: 600, fontSize: '1rem' }}>
                                ₹
                              </Box>
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      label="Transfer Date"
                      placeholder="DD-MM-YYYY"
                      value={transferDate}
                      onChange={e => setTransferDate(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-calendar-event-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      select
                      fullWidth
                      label="Service Type"
                      value={serviceType}
                      onChange={e => setServiceType(e.target.value)}
                      slotProps={{
                        inputLabel: { shrink: true },
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-briefcase-4-line" />
                            </InputAdornment>
                          ),
                        },
                        select: { displayEmpty: true },
                      }}
                    >
                      <MenuItem value="" disabled>
                        Select service type
                      </MenuItem>
                      {SERVICE_TYPE_OPTIONS.map(option => (
                        <MenuItem key={option} value={option}>
                          {option}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      label="Invoice No"
                      placeholder="Auto (e.g. KP0001/04/12)"
                      value={invoiceNo}
                      onChange={e => setInvoiceNo(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-bill-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      label="Invoice Date"
                      placeholder="DD-MM-YYYY/001"
                      value={invoiceDate}
                      onChange={e => setInvoiceDate(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <i className="ri-calendar-todo-line" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    {submitError && (
                      <Typography variant="body2" color="error" sx={{ mb: 2 }}>
                        {submitError}
                      </Typography>
                    )}
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, pt: 1 }}>
                      <Button
                        type="submit"
                        variant="contained"
                        disabled={submitting}
                        startIcon={<i className="ri-check-line" />}
                      >
                        {submitting ? 'Saving...' : 'Submit Details'}
                      </Button>
                      <Button
                        type="button"
                        variant="outlined"
                        color="secondary"
                        onClick={handleReset}
                        disabled={submitting}
                      >
                        Reset
                      </Button>
                      <Button
                        component={Link}
                        href="/payment-details"
                        variant="text"
                        color="secondary"
                        disabled={submitting}
                      >
                        Cancel
                      </Button>
                    </Box>
                  </Grid>
                </Grid>
              </CardContent>
            </form>
          </Card>
        </Grid>
      </Grid>
    </Fade>
  );
}
