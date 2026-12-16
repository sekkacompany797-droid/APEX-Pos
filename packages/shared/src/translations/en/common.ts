export interface TranslationShape {
  app: {
    name: string;
    category: string;
    tagline: string;
    description: string;
    areasLabel: string;
  };
  areas: {
    sales: string;
    inventory: string;
    customers: string;
    suppliers: string;
    purchases: string;
    expenses: string;
    reports: string;
    business: string;
  };
  language: {
    label: string;
    english: string;
    arabic: string;
    selectEnglish: string;
    selectArabic: string;
  };
  actions: {
    cancel: string;
    close: string;
    continue: string;
    dismiss: string;
    save: string;
    add: string;
    print: string;
    delete: string;
    select: string;
  };
  states: {
    loading: string;
    emptyTitle: string;
    emptyDescription: string;
    errorTitle: string;
    errorDescription: string;
    saved: string;
  };
  fields: {
    required: string;
    chooseOption: string;
  };
  auth: {
    title: string;
    subtitle: string;
    email: string;
    password: string;
    signIn: string;
    createAccount: string;
    backToSignIn: string;
    signingIn: string;
    invalidCredentials: string;
    rateLimited: string;
    unavailable: string;
    sessionExpired: string;
    signOut: string;
    loadingSession: string;
  };
  users: {
    title: string;
    subtitle: string;
  };
  inventory: {
    title: string;
    subtitle: string;
    products: string;
    categories: string;
    stock: string;
    addProduct: string;
    editProduct: string;
    addCategory: string;
    editCategory: string;
    recordMovement: string;
    search: string;
    allCategories: string;
    allStatuses: string;
    active: string;
    inactive: string;
    archived: string;
    lowStockOnly: string;
    product: string;
    sku: string;
    barcode: string;
    nameEnglish: string;
    nameArabic: string;
    descriptionEnglish: string;
    descriptionArabic: string;
    category: string;
    purchasePrice: string;
    salePrice: string;
    cost: string;
    unit: string;
    quantity: string;
    initialStock: string;
    initialStockReason: string;
    lowStockThreshold: string;
    status: string;
    actions: string;
    edit: string;
    saveProduct: string;
    saveCategory: string;
    movementType: string;
    stockIn: string;
    stockOut: string;
    adjustment: string;
    saleMovement: string;
    movementQuantity: string;
    reason: string;
    date: string;
    previousQuantity: string;
    newQuantity: string;
    saveMovement: string;
    noProducts: string;
    noCategories: string;
    noMovements: string;
    pageOf: string;
    previousPage: string;
    nextPage: string;
    delete: string;
    confirmDelete: string;
    productSaved: string;
    categorySaved: string;
    movementSaved: string;
    productDeleted: string;
    categoryDeleted: string;
    categoryDeactivated: string;
    productRestored: string;
    restore: string;
    nameRequired: string;
    skuRequired: string;
    invalidForm: string;
    requestFailed: string;
    unauthorized: string;
    stockConflict: string;
    categoryConflict: string;
    productArchived: string;
    permissionDenied: string;
    serverUnavailable: string;
    retry: string;
    unitPiece: string;
    unitKg: string;
    unitGram: string;
    unitLiter: string;
    unitMeter: string;
    unitPack: string;
    currency: string;
  };
  sales: {
    title: string;
    checkout: string;
    invoices: string;
    invoiceHistory: string;
    searchProducts: string;
    scanHint: string;
    addToCart: string;
    cart: string;
    cartEmpty: string;
    availableStock: string;
    removeItem: string;
    subtotal: string;
    discount: string;
    tax: string;
    total: string;
    paymentMethod: string;
    cash: string;
    card: string;
    split: string;
    cashAmount: string;
    cardAmount: string;
    completeSale: string;
    completingSale: string;
    searchInvoices: string;
    noInvoices: string;
    invoiceNumber: string;
    issueDate: string;
    cashier: string;
    payment: string;
    status: string;
    completed: string;
    printInvoice: string;
    saleComplete: string;
    invoiceDetails: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
    discountNotAllowed: string;
    paymentMismatch: string;
    discountTooLarge: string;
    insufficientStock: string;
    productUnavailable: string;
    productNotFound: string;
    checkoutFailed: string;
    permissionDenied: string;
    startDate: string;
    endDate: string;
    allPayments: string;
    invoiceNotFound: string;
    loadingInvoices: string;
    items: string;
    taxRate: string;
    printFailed: string;
    dateFormatHint: string;
    customer: string;
    walkIn: string;
    searchCustomers: string;
    selectCustomer: string;
    customerArchived: string;
    customerLoadFailed: string;
  };
  customers: {
    title: string;
    subtitle: string;
    add: string;
    edit: string;
    search: string;
    type: string;
    individual: string;
    business: string;
    nameEnglish: string;
    nameArabic: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
    status: string;
    active: string;
    archived: string;
    allStatuses: string;
    actions: string;
    archiveAction: string;
    details: string;
    transactions: string;
    transactionCount: string;
    purchaseTotal: string;
    paidTotal: string;
    outstandingBalance: string;
    invoiceNumber: string;
    date: string;
    paymentMethod: string;
    noCustomers: string;
    noTransactions: string;
    confirmArchive: string;
    saved: string;
    archivedSuccess: string;
    duplicateContact: string;
    requestFailed: string;
    back: string;
    viewDetails: string;
    recordPayment: string;
    paymentAmount: string;
    reference: string;
    savePayment: string;
    statement: string;
  };
  suppliers: {
    title: string;
    subtitle: string;
    add: string;
    edit: string;
    search: string;
    nameEnglish: string;
    nameArabic: string;
    companyEnglish: string;
    companyArabic: string;
    contactName: string;
    phone: string;
    email: string;
    address: string;
    registrationNumber: string;
    notes: string;
    status: string;
    active: string;
    archived: string;
    allStatuses: string;
    actions: string;
    archiveAction: string;
    details: string;
    transactions: string;
    noSuppliers: string;
    noTransactions: string;
    confirmArchive: string;
    saved: string;
    archivedSuccess: string;
    duplicateContact: string;
    companyNameIncomplete: string;
    requestFailed: string;
    back: string;
    financialsPending: string;
  };
  purchases: {
    title: string;
    subtitle: string;
    newInvoice: string;
    invoiceNumber: string;
    supplierInvoiceNumber: string;
    supplier: string;
    searchSuppliers: string;
    searchProducts: string;
    product: string;
    items: string;
    quantity: string;
    unitCost: string;
    lineTotal: string;
    addItem: string;
    removeItem: string;
    invoiceDate: string;
    subtotal: string;
    discount: string;
    taxRate: string;
    tax: string;
    total: string;
    paid: string;
    outstandingBalance: string;
    paymentStatus: string;
    unpaid: string;
    partiallyPaid: string;
    fullyPaid: string;
    savePurchase: string;
    savingPurchase: string;
    invoiceHistory: string;
    searchInvoices: string;
    noPurchases: string;
    noProducts: string;
    noSuppliers: string;
    details: string;
    recordPayment: string;
    paymentAmount: string;
    paymentMethod: string;
    cash: string;
    bankTransfer: string;
    card: string;
    cheque: string;
    other: string;
    reference: string;
    savePayment: string;
    paymentSaved: string;
    purchaseSaved: string;
    supplierArchived: string;
    supplierInvoiceExists: string;
    discountTooLarge: string;
    paymentExceedsBalance: string;
    stockConflict: string;
    productArchived: string;
    permissionDenied: string;
    invalidForm: string;
    requestFailed: string;
    retry: string;
  };
  expenses: {
    title: string;
    category: string;
    date: string;
    description: string;
    amount: string;
    paymentMethod: string;
    reference: string;
  };
  returns: {
    title: string;
    sales: string;
    purchases: string;
    invoiceId: string;
    purchaseId: string;
    productId: string;
    quantity: string;
    reason: string;
    restock: string;
    create: string;
  };
  reports: { title: string };
  settings: {
    title: string;
    businessName: string;
    businessNameAr: string;
    currency: string;
    taxRate: string;
    phone: string;
    email: string;
    address: string;
    taxNumber: string;
    invoicePrefix: string;
    purchasePrefix: string;
    language: string;
  };
}

const en = {
  app: {
    name: "APEX POS",
    category: "A BUSINESS PLATFORM FOR EVERYDAY TRADE",
    tagline: "Trade moves. Your business stays clear.",
    description: "From the counter to the back office, bring every day into better flow.",
    areasLabel: "A clear color for every part of your business",
  },
  areas: {
    sales: "Sales",
    inventory: "Inventory",
    customers: "Customers",
    suppliers: "Suppliers",
    purchases: "Purchases",
    expenses: "Expenses",
    reports: "Reports",
    business: "Business",
  },
  language: {
    label: "Language",
    english: "English",
    arabic: "العربية",
    selectEnglish: "Switch language to English",
    selectArabic: "تغيير اللغة إلى العربية",
  },
  actions: {
    cancel: "Cancel",
    close: "Close",
    continue: "Continue",
    dismiss: "Dismiss",
    save: "Save",
    add: "Add",
    print: "Print",
    delete: "Delete",
    select: "Select",
  },
  states: {
    loading: "Loading",
    emptyTitle: "Nothing to show yet",
    emptyDescription: "When information is available, it will appear here.",
    errorTitle: "Something went wrong",
    errorDescription: "Please try again. If the problem continues, contact support.",
    saved: "Saved successfully.",
  },
  fields: {
    required: "This field is required.",
    chooseOption: "Choose an option",
  },
  auth: {
    title: "Sign in to APEX POS",
    subtitle: "Use your business account to access products and inventory.",
    email: "Email address",
    password: "Password",
    signIn: "Sign in",
    createAccount: "Create business account",
    backToSignIn: "Back to sign in",
    signingIn: "Signing in…",
    invalidCredentials: "The email or password is incorrect.",
    rateLimited: "Too many sign-in attempts. Wait a few minutes and try again.",
    unavailable: "Sign in is unavailable. Check your API and database connection.",
    sessionExpired: "Your session expired. Sign in again to continue.",
    signOut: "Sign out",
    loadingSession: "Checking your session…",
  },
  users: {
    title: "Users & Permissions",
    subtitle: "Manage employees and account access.",
  },
  inventory: {
    title: "Products & inventory",
    subtitle: "Manage your catalog and stock from one place.",
    products: "Products",
    categories: "Categories",
    stock: "Stock",
    addProduct: "Add product",
    editProduct: "Edit product",
    addCategory: "Add category",
    editCategory: "Edit category",
    recordMovement: "Record stock movement",
    search: "Search name, SKU or barcode",
    allCategories: "All categories",
    allStatuses: "All statuses",
    active: "Active",
    inactive: "Inactive",
    archived: "Archived",
    lowStockOnly: "Low stock only",
    product: "Product",
    sku: "SKU",
    barcode: "Barcode",
    nameEnglish: "Name (English)",
    nameArabic: "Name (Arabic)",
    descriptionEnglish: "Description (English)",
    descriptionArabic: "Description (Arabic)",
    category: "Category",
    purchasePrice: "Purchase price",
    salePrice: "Sale price",
    cost: "Cost",
    unit: "Unit",
    quantity: "Quantity",
    initialStock: "Opening stock",
    initialStockReason: "Opening stock reason",
    lowStockThreshold: "Low-stock alert at",
    status: "Status",
    actions: "Actions",
    edit: "Edit",
    saveProduct: "Save product",
    saveCategory: "Save category",
    movementType: "Movement type",
    stockIn: "Stock in",
    stockOut: "Stock out",
    adjustment: "Set stock count",
    saleMovement: "Sale",
    movementQuantity: "Quantity",
    reason: "Reason",
    date: "Date",
    previousQuantity: "Previous",
    newQuantity: "New stock",
    saveMovement: "Record movement",
    noProducts: "No products found",
    noCategories: "No categories yet",
    noMovements: "No stock movements yet",
    pageOf: "Page {{page}} of {{pages}}",
    previousPage: "Previous page",
    nextPage: "Next page",
    delete: "Delete",
    confirmDelete: "Delete this item? This cannot be undone if it has no history.",
    productSaved: "Product saved.",
    categorySaved: "Category saved.",
    movementSaved: "Stock movement recorded.",
    productDeleted: "Product deleted.",
    categoryDeleted: "Category deleted.",
    categoryDeactivated: "Category deactivated.",
    productRestored: "Product restored as inactive.",
    restore: "Restore",
    nameRequired: "Enter the product or category name in both languages.",
    skuRequired: "A unique SKU is required.",
    invalidForm: "Check the highlighted fields and try again.",
    requestFailed: "The request could not be completed.",
    unauthorized: "Your session cannot access inventory. Sign in with an inventory-enabled account.",
    stockConflict: "There is not enough stock for this movement.",
    categoryConflict: "This category is still used by products.",
    productArchived: "Archived products cannot be changed or receive stock movements.",
    permissionDenied: "Your account does not have permission for this action.",
    serverUnavailable: "Cannot connect to the API. Check the API URL and server status.",
    retry: "Retry",
    unitPiece: "Piece",
    unitKg: "Kilogram",
    unitGram: "Gram",
    unitLiter: "Liter",
    unitMeter: "Meter",
    unitPack: "Pack",
    currency: "EGP",
  },
  sales: {
    title: "Sales & checkout",
    checkout: "Checkout",
    invoices: "Sales Invoices",
    invoiceHistory: "Invoice history",
    searchProducts: "Search name, SKU or barcode",
    scanHint: "Scan a barcode or search by product name or code.",
    addToCart: "Add to cart",
    cart: "Current sale",
    cartEmpty: "Add an in-stock product to start a sale.",
    availableStock: "Available",
    removeItem: "Remove",
    subtotal: "Subtotal",
    discount: "Discount",
    tax: "Tax",
    total: "Amount due",
    paymentMethod: "Payment method",
    cash: "Cash",
    card: "Card",
    split: "Split payment",
    cashAmount: "Cash amount",
    cardAmount: "Card amount",
    completeSale: "Complete sale",
    completingSale: "Completing sale…",
    searchInvoices: "Search invoice, SKU or product",
    noInvoices: "No invoices match these filters.",
    invoiceNumber: "Invoice number",
    issueDate: "Date",
    cashier: "Cashier",
    payment: "Payment",
    status: "Status",
    completed: "Completed",
    printInvoice: "Print invoice",
    saleComplete: "Sale completed and stock updated.",
    invoiceDetails: "Invoice details",
    quantity: "Quantity",
    unitPrice: "Unit price",
    lineTotal: "Line total",
    discountNotAllowed: "Your account cannot apply discounts.",
    paymentMismatch: "Payment amounts must equal the amount due.",
    discountTooLarge: "Discount cannot exceed the subtotal.",
    insufficientStock: "Available stock is not enough to complete this sale.",
    productUnavailable: "This product is not available for sale.",
    productNotFound: "A selected product could not be found.",
    checkoutFailed: "The sale could not be completed. No stock was changed.",
    permissionDenied: "Your account does not have permission for sales.",
    startDate: "From date",
    endDate: "To date",
    allPayments: "All payment methods",
    invoiceNotFound: "Invoice details are unavailable.",
    loadingInvoices: "Loading invoices…",
    items: "Items",
    taxRate: "Tax rate",
    printFailed: "The invoice could not be opened for printing.",
    dateFormatHint: "YYYY-MM-DD",
    customer: "Customer",
    walkIn: "Walk-in customer",
    searchCustomers: "Search customers by name or phone",
    selectCustomer: "Select a customer",
    customerArchived: "This customer is archived and cannot be selected.",
    customerLoadFailed: "Customer selection is unavailable; complete the sale as a walk-in.",
  },
  customers: {
    title: "Customers",
    subtitle: "Keep customer contacts and their actual purchase history together.",
    add: "Add customer",
    edit: "Edit customer",
    search: "Search by name, phone or email",
    type: "Customer type",
    individual: "Individual",
    business: "Business",
    nameEnglish: "Name (English)",
    nameArabic: "Name (Arabic)",
    phone: "Phone",
    email: "Email",
    address: "Address",
    notes: "Notes",
    status: "Status",
    active: "Active",
    archived: "Archived",
    allStatuses: "All statuses",
    actions: "Actions",
    archiveAction: "Archive",
    details: "Customer details",
    transactions: "Sales history",
    transactionCount: "Completed sales",
    purchaseTotal: "Purchase total",
    paidTotal: "Paid",
    outstandingBalance: "Outstanding",
    invoiceNumber: "Invoice",
    date: "Date",
    paymentMethod: "Payment",
    noCustomers: "No customers found",
    noTransactions: "No sales are linked to this customer yet.",
    confirmArchive: "Archive this customer? Existing sales and invoices will be preserved.",
    saved: "Customer saved.",
    archivedSuccess: "Customer archived. Sales history remains available.",
    duplicateContact: "A customer already uses this phone number or email.",
    requestFailed: "The customer request could not be completed.",
    back: "Back to customers",
    viewDetails: "View details",
    recordPayment: "Record customer payment",
    paymentAmount: "Payment amount",
    reference: "Payment reference",
    savePayment: "Save payment",
    statement: "Account statement",
  },
  suppliers: {
    title: "Suppliers",
    subtitle: "Keep supplier contacts and company details organized.",
    add: "Add supplier",
    edit: "Edit supplier",
    search: "Search by supplier, company, phone or email",
    nameEnglish: "Supplier name (English)",
    nameArabic: "Supplier name (Arabic)",
    companyEnglish: "Company name (English)",
    companyArabic: "Company name (Arabic)",
    contactName: "Contact person",
    phone: "Phone",
    email: "Email",
    address: "Address",
    registrationNumber: "Company registration number",
    notes: "Notes",
    status: "Status",
    active: "Active",
    archived: "Archived",
    allStatuses: "All statuses",
    actions: "Actions",
    archiveAction: "Archive",
    details: "Supplier details",
    transactions: "Supplier transactions",
    noSuppliers: "No suppliers found",
    noTransactions: "No supplier transactions are linked yet.",
    confirmArchive: "Archive this supplier? Existing transaction records will be preserved.",
    saved: "Supplier saved.",
    archivedSuccess: "Supplier archived. Its history remains available.",
    duplicateContact: "A supplier already uses this phone number or email.",
    companyNameIncomplete: "Enter the company name in both languages or leave both fields blank.",
    requestFailed: "The supplier request could not be completed.",
    back: "Back to suppliers",
    financialsPending: "Supplier invoices and payments appear in the purchase history.",
  },
  purchases: {
    title: "Purchases",
    subtitle: "Receive supplier invoices, update stock, and track payments.",
    newInvoice: "New purchase",
    invoiceNumber: "Purchase number",
    supplierInvoiceNumber: "Supplier invoice number",
    supplier: "Supplier",
    searchSuppliers: "Search suppliers by name or company",
    searchProducts: "Search products by name, SKU or barcode",
    product: "Product",
    items: "Invoice items",
    quantity: "Quantity received",
    unitCost: "Unit cost",
    lineTotal: "Line total",
    addItem: "Add",
    removeItem: "Remove",
    invoiceDate: "Invoice date",
    subtotal: "Subtotal",
    discount: "Discount",
    taxRate: "Tax rate (%)",
    tax: "Tax",
    total: "Invoice total",
    paid: "Paid",
    outstandingBalance: "Outstanding",
    paymentStatus: "Payment status",
    unpaid: "Unpaid",
    partiallyPaid: "Partially paid",
    fullyPaid: "Paid",
    savePurchase: "Receive invoice",
    savingPurchase: "Saving invoice…",
    invoiceHistory: "Purchase history",
    searchInvoices: "Search invoice, supplier or product",
    noPurchases: "No purchase invoices found.",
    noProducts: "No matching products found.",
    noSuppliers: "No matching suppliers found.",
    details: "Invoice details",
    recordPayment: "Record payment",
    paymentAmount: "Payment amount",
    paymentMethod: "Payment method",
    cash: "Cash",
    bankTransfer: "Bank transfer",
    card: "Card",
    cheque: "Cheque",
    other: "Other",
    reference: "Payment reference",
    savePayment: "Save payment",
    paymentSaved: "Supplier payment recorded.",
    purchaseSaved: "Purchase invoice received and stock updated.",
    supplierArchived: "Archived suppliers cannot receive new invoices.",
    supplierInvoiceExists: "This supplier invoice number is already recorded.",
    discountTooLarge: "Discount cannot exceed the invoice subtotal.",
    paymentExceedsBalance: "Payment cannot exceed the outstanding balance.",
    stockConflict: "Stock changed during receipt. Refresh and retry.",
    productArchived: "Archived products cannot receive stock.",
    permissionDenied: "Your account does not have permission for purchases.",
    invalidForm: "Check the purchase details and try again.",
    requestFailed: "The purchase request could not be completed.",
    retry: "Retry",
  },
  expenses: {
    title: "Expenses",
    category: "Expense category",
    date: "Expense date",
    description: "Description",
    amount: "Amount",
    paymentMethod: "Payment method",
    reference: "Reference",
  },
  returns: {
    title: "Returns",
    sales: "Sales return",
    purchases: "Purchase return",
    invoiceId: "Sale / invoice ID",
    purchaseId: "Purchase ID",
    productId: "Product ID",
    quantity: "Quantity",
    reason: "Reason",
    restock: "Restock returned items",
    create: "Create return",
  },
  reports: { title: "Financial reports" },
  settings: {
    title: "Business settings",
    businessName: "Business name",
    businessNameAr: "Arabic business name",
    currency: "Currency",
    taxRate: "Tax rate (basis points)",
    phone: "Phone",
    email: "Email",
    address: "Address",
    taxNumber: "Tax number",
    invoicePrefix: "Invoice prefix",
    purchasePrefix: "Purchase prefix",
    language: "Language",
  },
} satisfies TranslationShape;

export default en;
