const express = require('express');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();

// HDFC Smart Hub configuration from environment variables
const MERCHANT_ID = process.env.MERCHANT_ID;
const MERCHANT_KEY = process.env.MERCHANT_KEY;
const API_ENDPOINT = process.env.API_ENDPOINT || 'https://smartgateway.hdfcbank.com/gateway';
const REDIRECT_URL = process.env.REDIRECT_URL || 'http://localhost:3000/payment/callback';
const CANCEL_URL = process.env.CANCEL_URL || 'http://localhost:3000/payment/cancel';

// Sample products for demo
const DEMO_PRODUCTS = [
    { id: 1, name: 'Basic Plan', price: 999, description: 'Basic subscription plan' },
    { id: 2, name: 'Premium Plan', price: 1999, description: 'Premium subscription plan' },
    { id: 3, name: 'Enterprise Plan', price: 4999, description: 'Enterprise subscription plan' }
];

// API endpoint to create payment order
router.post('/api/createPaymentOrder', async (req, res) => {
    const { amount, currency = 'INR', customerInfo, orderRef } = req.body;

    // Validate required fields
    if (!amount || !customerInfo || !orderRef) {
        return res.status(400).json({ 
            success: false, 
            message: 'Missing required fields: amount, customerInfo, orderRef' 
        });
    }

    // Construct request body as per HDFC Smart Gateway docs
    const requestBody = {
        merchantId: MERCHANT_ID,
        orderId: orderRef,
        amount: parseFloat(amount),
        currency: currency,
        redirectUrl: REDIRECT_URL,
        cancelUrl: CANCEL_URL,
        customer: {
            name: customerInfo.name,
            email: customerInfo.email,
            phone: customerInfo.phone,
            address: customerInfo.address || 'Demo Address',
            city: customerInfo.city || 'Demo City',
            state: customerInfo.state || 'Demo State',
            pincode: customerInfo.pincode || '123456',
            country: customerInfo.country || 'India'
        },
        // Additional fields as required by HDFC Smart Hub
        productInfo: `Payment of ₹${amount}`,
        txnType: 'SALE',
        language: 'EN'
    };

    try {
        console.log('Creating payment order with HDFC Smart Hub...');
        console.log('Request Body:', JSON.stringify(requestBody, null, 2));

        // Make API call to HDFC Smart Gateway
        const response = await axios.post(`${API_ENDPOINT}/createOrder`, requestBody, {
            headers: {
                'Authorization': `Key ${MERCHANT_KEY}`,
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            timeout: 30000 // 30 second timeout
        });

        console.log('HDFC Response:', response.data);

        // Response will contain checkout URL or token
        res.json({ 
            success: true, 
            orderId: orderRef,
            checkoutUrl: response.data.checkoutUrl || response.data.paymentUrl,
            token: response.data.token || response.data.orderToken,
            message: 'Payment order created successfully'
        });

    } catch (error) {
        console.error('HDFC Smart Hub API Error:', error.message);
        console.error('Error Details:', error.response?.data || error);

        // For demo purposes, simulate success when credentials are not configured
        if (!MERCHANT_ID || MERCHANT_ID === 'your_merchant_id_here') {
            console.log('Demo mode: Simulating successful order creation');
            res.json({ 
                success: true, 
                orderId: orderRef,
                checkoutUrl: `${req.protocol}://${req.get('host')}/payment/demo-gateway?orderId=${orderRef}&amount=${amount}`,
                token: 'DEMO_TOKEN_' + Date.now(),
                message: 'Demo payment order created (configure real credentials in .env)'
            });
        } else {
            res.status(500).json({ 
                success: false, 
                message: 'Error creating payment order',
                error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
            });
        }
    }
});

// Payment page - redirect to home since payment form is now on home page
router.get('/', (req, res) => {
    res.redirect('/');
});

// Initiate payment
router.post('/initiate', async (req, res) => {
    try {
        const { amount, customerName, customerEmail, customerPhone } = req.body;
        
        // Validate amount
        const paymentAmount = parseFloat(amount);
        if (!paymentAmount || paymentAmount <= 0) {
            return res.status(400).render('payment/error', {
                title: 'Payment Error',
                error: 'Please enter a valid payment amount'
            });
        }

        // Generate unique order ID
        const orderId = 'ORD_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        
        // Prepare customer info
        const customerInfo = {
            name: customerName,
            email: customerEmail,
            phone: customerPhone,
            address: 'Demo Address',
            city: 'Demo City',
            state: 'Demo State',
            pincode: '123456',
            country: 'India'
        };

        // Create payment order via API
        try {
            const orderResponse = await axios.post(`${req.protocol}://${req.get('host')}/payment/api/createPaymentOrder`, {
                amount: paymentAmount,
                currency: 'INR',
                customerInfo: customerInfo,
                orderRef: orderId
            });

            if (orderResponse.data.success) {
                // Redirect to HDFC Smart Hub or show processing page
                res.render('payment/process', {
                    title: 'Processing Payment',
                    orderId: orderId,
                    amount: paymentAmount,
                    customer: customerInfo,
                    checkoutUrl: orderResponse.data.checkoutUrl,
                    token: orderResponse.data.token,
                    isDemo: !MERCHANT_ID || MERCHANT_ID === 'your_merchant_id_here'
                });
            } else {
                throw new Error(orderResponse.data.message || 'Failed to create payment order');
            }

        } catch (apiError) {
            console.error('API Error:', apiError.message);
            res.status(500).render('payment/error', {
                title: 'Payment Error',
                error: 'Failed to create payment order. Please try again.'
            });
        }

    } catch (error) {
        console.error('Payment initiation error:', error);
        res.status(500).render('payment/error', {
            title: 'Payment Error',
            error: 'Failed to initiate payment. Please try again.'
        });
    }
});

// Payment callback (success/failure)
router.post('/callback', (req, res) => {
    try {
        // In real implementation, you would decrypt and verify the response
        const { order_status, order_id, tracking_id, bank_ref_no, failure_message } = req.body;
        
        if (order_status === 'Success') {
            res.render('payment/success', {
                title: 'Payment Successful',
                orderId: order_id || 'DEMO_ORDER_123',
                trackingId: tracking_id || 'TXN_' + Date.now(),
                bankRefNo: bank_ref_no || 'BANK_REF_' + Date.now()
            });
        } else {
            res.render('payment/failure', {
                title: 'Payment Failed',
                orderId: order_id || 'DEMO_ORDER_123',
                errorMessage: failure_message || 'Transaction was cancelled or failed'
            });
        }
    } catch (error) {
        console.error('Payment callback error:', error);
        res.status(500).render('payment/error', {
            title: 'Payment Error',
            error: 'Error processing payment response'
        });
    }
});

// Demo gateway page (for testing when real credentials are not configured)
router.get('/demo-gateway', (req, res) => {
    const { orderId, amount } = req.query;
    res.render('payment/demo-gateway', {
        title: 'Demo Payment Gateway',
        orderId: orderId,
        amount: amount,
        callbackUrl: REDIRECT_URL
    });
});

// Handle cancelled payments
router.get('/cancel', (req, res) => {
    res.render('payment/cancel', {
        title: 'Payment Cancelled'
    });
});

// Demo success endpoint (for testing)
router.get('/demo-success', (req, res) => {
    res.render('payment/success', {
        title: 'Payment Successful',
        orderId: 'DEMO_ORDER_' + Date.now(),
        trackingId: 'TXN_DEMO_' + Date.now(),
        bankRefNo: 'BANK_REF_DEMO_' + Date.now()
    });
});

// Demo failure endpoint (for testing)
router.get('/demo-failure', (req, res) => {
    res.render('payment/failure', {
        title: 'Payment Failed',
        orderId: 'DEMO_ORDER_' + Date.now(),
        errorMessage: 'Demo transaction failure for testing purposes'
    });
});

module.exports = router;