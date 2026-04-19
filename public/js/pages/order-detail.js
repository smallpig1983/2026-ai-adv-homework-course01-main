const { createApp, ref, onMounted } = Vue;

const AUTO_VERIFY_INTERVAL_MS = 5000;
const AUTO_VERIFY_MAX_ATTEMPTS = 6;

createApp({
  setup() {
    if (!Auth.requireAuth()) return {};

    const el = document.getElementById('app');
    const orderId = el.dataset.orderId;
    const paymentResult = ref(el.dataset.paymentResult || null);

    const order = ref(null);
    const loading = ref(true);
    const paying = ref(false);
    const verifying = ref(false);

    const statusMap = {
      pending: { label: '待付款', cls: 'bg-apricot/20 text-apricot' },
      paid: { label: '已付款', cls: 'bg-sage/20 text-sage' },
      failed: { label: '付款失敗', cls: 'bg-red-100 text-red-600' },
    };

    const paymentMessages = {
      success: { text: '付款成功！感謝您的購買。', cls: 'bg-sage/10 text-sage border border-sage/20' },
      failed: { text: '付款失敗，請重新嘗試付款。', cls: 'bg-red-50 text-red-600 border border-red-100' },
      processing: { text: '正在確認付款狀態中，請稍候。', cls: 'bg-apricot/10 text-apricot border border-apricot/20' },
      cancel: { text: '付款已取消。', cls: 'bg-apricot/10 text-apricot border border-apricot/20' },
    };

    function submitEcpayForm(payload) {
      const form = document.createElement('form');
      form.method = payload.method || 'POST';
      form.action = payload.action;
      form.style.display = 'none';

      Object.entries(payload.fields || {}).forEach(([key, value]) => {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = key;
        input.value = String(value ?? '');
        form.appendChild(input);
      });

      document.body.appendChild(form);
      form.submit();
    }

    async function startEcpayCheckout() {
      if (!order.value || paying.value) return;

      paying.value = true;
      try {
        const res = await apiFetch(`/api/orders/${order.value.id}/payments/ecpay/checkout`, {
          method: 'POST',
          body: JSON.stringify({})
        });
        submitEcpayForm(res.data);
      } catch (error) {
        Notification.show(error?.data?.message || '建立付款失敗', 'error');
      } finally {
        paying.value = false;
      }
    }

    async function verifyPayment(finalCheck = false) {
      if (!order.value || verifying.value) return null;

      verifying.value = true;
      try {
        const res = await apiFetch(`/api/orders/${order.value.id}/payments/ecpay/verify`, {
          method: 'POST',
          body: JSON.stringify({ finalCheck })
        });

        order.value = res.data;
        if (order.value.status === 'paid') paymentResult.value = 'success';
        else if (order.value.status === 'failed') paymentResult.value = 'failed';
        else paymentResult.value = 'processing';

        return order.value.status;
      } catch (error) {
        Notification.show(error?.data?.message || '付款查詢失敗', 'error');
        return null;
      } finally {
        verifying.value = false;
      }
    }

    async function autoVerifyPayment() {
      if (!order.value || order.value.status !== 'pending') return;

      paymentResult.value = 'processing';

      for (let attempt = 1; attempt <= AUTO_VERIFY_MAX_ATTEMPTS; attempt += 1) {
        const isFinalAttempt = attempt === AUTO_VERIFY_MAX_ATTEMPTS;
        const status = await verifyPayment(isFinalAttempt);

        if (!status || status === 'paid' || status === 'failed') return;

        await new Promise((resolve) => setTimeout(resolve, AUTO_VERIFY_INTERVAL_MS));
      }
    }

    async function handleManualVerify() {
      await verifyPayment(true);
    }

    onMounted(async function () {
      try {
        const res = await apiFetch('/api/orders/' + orderId);
        order.value = res.data;

        if (paymentResult.value === 'processing' && order.value.status === 'pending') {
          await autoVerifyPayment();
        }
      } catch (error) {
        Notification.show(error?.data?.message || '載入訂單失敗', 'error');
      } finally {
        loading.value = false;
      }
    });

    return {
      order,
      loading,
      paying,
      verifying,
      paymentResult,
      statusMap,
      paymentMessages,
      startEcpayCheckout,
      handleManualVerify
    };
  }
}).mount('#app');
