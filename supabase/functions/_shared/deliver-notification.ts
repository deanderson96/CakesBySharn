import { sendCustomerEmail, UnknownDelivery, type EmailDetails } from './customer-email.ts';

type DbClient = any;
export async function deliverNotification(database: DbClient, enquiryId: string, to: string,
  details: EmailDetails, retry = false): Promise<{ sent: boolean; status: string }> {
  const kind = details.kind;
  if (retry) {
    const { data, error } = await database.from('customer_email_notifications')
      .update({ status: 'pending', attempted_at: new Date().toISOString(), failure_reason: null })
      .eq('enquiry_id', enquiryId).eq('kind', kind).eq('status', 'failed').select('id').maybeSingle();
    if (error) throw error;
    if (!data) return { sent: false, status: 'Not retryable: notification is pending or already sent' };
  } else {
    const { error } = await database.from('customer_email_notifications').insert({
      enquiry_id: enquiryId, kind, status: 'pending'
    });
    if (error) {
      if (error.code === '23505') return { sent: false, status: 'Already queued or sent' };
      throw error;
    }
  }
  let accepted = false;
  try {
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error('Customer email unavailable');
    const providerId = await sendCustomerEmail(to, details, enquiryId + ':' + kind);
    accepted = true;
    const { error } = await database.from('customer_email_notifications')
      .update({ status: 'sent', provider_message_id: providerId, sent_at: new Date().toISOString(), failure_reason: null })
      .eq('enquiry_id', enquiryId).eq('kind', kind);
    if (error) throw error;
    return { sent: true, status: 'sent' };
  } catch (error) {
    // Do not turn an accepted or uncertain message into a second send.
    if (accepted || error instanceof UnknownDelivery) {
      console.error('Check provider history before retrying', kind);
      return {sent: accepted, status:'unconfirmed'};
    }
    console.error('Customer email unavailable', kind);
    const {error: auditError} = await database.from('customer_email_notifications')
      .update({ status: 'failed', failure_reason: 'Delivery failed; administrator retry required' })
      .eq('enquiry_id', enquiryId).eq('kind', kind).eq('status', 'pending');
    if (auditError) console.error('Unable to record delivery failure', kind);
    return { sent: false, status: 'failed' };
  }
}
