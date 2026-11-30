// Client confirmed answers, 30 Nov 2026 (LocalGifts_Confirmed_Answers.pdf). Loaded last, so these replace older wording.
//   Answer 6: refund statuses "Refund pending" / "Terugbetaling in behandeling", "Refunded" / "Terugbetaald", "Cancelled" / "Geannuleerd";
//             "Refunded" only after the payment provider confirmed the refund (until then the Gift reads pending).
//   Answer 12: a paid Gift whose delivery is scheduled reads "Scheduled" / "Gepland" with the date and time.
const answers30nov = {
  en: {
    'voucher.status.REFUND_PENDING': 'Refund pending',
    'mygifts.badge.refund_pending': 'Refund pending',
    'given.status.refund_pending': 'Refund pending',
    'journey.refund_pending': 'Refund pending',
    'delivery.status.scheduled': 'Scheduled',
    'journey.scheduled': 'Scheduled',
    'checkout.thankyou.status_scheduled': 'Scheduled',
    'given.tabs.scheduled': 'Scheduled',
    'given.planned_for': 'Scheduled for {date}',
    'calendar.v1.gift.scheduled': 'Scheduled',
  },
  nl: {
    'voucher.status.REFUND_PENDING': 'Terugbetaling in behandeling',
    'mygifts.badge.refund_pending': 'Terugbetaling in behandeling',
    'given.status.refund_pending': 'Terugbetaling in behandeling',
    'journey.refund_pending': 'Terugbetaling in behandeling',
    'delivery.status.scheduled': 'Gepland',
    'journey.scheduled': 'Gepland',
    'checkout.thankyou.status_scheduled': 'Gepland',
    'given.tabs.scheduled': 'Gepland',
    'given.scheduled': 'gepland',
    'given.planned_for': 'Gepland voor {date}',
    'calendar.v1.gift.scheduled': 'Gepland',
  },
};

export default answers30nov;
