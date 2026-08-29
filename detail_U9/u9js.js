// ==================== API 配置 ====================
const API_BASE_URL = 'http://127.0.0.1:5000'; // Flask后端地址

// ==================== 状态管理 ====================
let currentPage = 1;
let pageSize = 20;
let filteredData = [];
let searchParams = {};
let allData = []; // 缓存所有数据
let lastUpdateTime = ''; // 数据更新时间

// ==================== 真实 API 调用 ====================

/**
 * 获取统计数据（从后端获取总体数据）
 */
async function fetchStatsFromAPI() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/so/shipping-status/stats`);
        const result = await response.json();

        if (result.success) {
            const data = result.data;
            return {
                pending: data.total - data.normal,
                overdue: data.overdue,
                within3Days: 0,
                within7Days: 0
            };
        } else {
            console.error('获取统计数据失败:', result.message);
            return { pending: 0, overdue: 0, within3Days: 0, within7Days: 0 };
        }
    } catch (error) {
        console.error('请求统计数据失败:', error);
        return { pending: 0, overdue: 0, within3Days: 0, within7Days: 0 };
    }
}

/**
 * 获取订单列表（支持本地筛选和分页）
 */
async function fetchOrdersFromAPI(params = {}, page = 1, size = 20) {
    try {
        // 构建查询参数
        const queryParams = new URLSearchParams();

        // 只传递后端支持的参数
        // 状态筛选在后端不支持，我们在前端处理

        const url = `${API_BASE_URL}/api/so/shipping-status${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
        console.log('🌐 请求URL:', url);

        const response = await fetch(url);
        const result = await response.json();

        if (!result.success) {
            console.error('❌ 获取订单数据失败:', result.message);
            return { total: 0, totalPages: 0, page: 1, size: size, data: [] };
        }

        // 保存更新时间
        if (result.updateTime) {
            lastUpdateTime = result.updateTime;
            updateHeaderTime(lastUpdateTime);
        }

        // 映射数据
        let mappedData = result.data.map(item => ({
            docNo: item.DocNo || '',
            customer: item.Customer || '',
            productName: item.ProductName || '',
            qty: item.Qty || 0,
            quantityShipped: item.Quantityshipped || 0,
            deliveryDate: item.DeliveryDate || '',
            deliveryStatus: item.DeliveryStatus || '',
            statusDesc: item.StatusDesc || '',
            salesperson: item.salesperson || ''
        }));

        // ========== 本地多字段模糊查询 ==========
        if (params.keyword) {
            const kw = params.keyword.toLowerCase().trim();
            mappedData = mappedData.filter(o => {
                const matchDocNo = o.docNo && o.docNo.toLowerCase().includes(kw);
                const matchCustomer = o.customer && o.customer.toLowerCase().includes(kw);
                const matchSalesperson = o.salesperson && o.salesperson.toLowerCase().includes(kw);
                return matchDocNo || matchCustomer || matchSalesperson;
            });
        }

        // 供应商筛选（本地）
        if (params.supplier) {
            const sup = params.supplier.toLowerCase().trim();
            mappedData = mappedData.filter(o =>
                o.customer && o.customer.toLowerCase().includes(sup)
            );
        }

        // ========== 状态筛选（本地） ==========
        if (params.status) {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const threeDaysLater = new Date(today);
            threeDaysLater.setDate(threeDaysLater.getDate() + 3);

            const sevenDaysLater = new Date(today);
            sevenDaysLater.setDate(sevenDaysLater.getDate() + 7);

            const formatDate = (date) => {
                const year = date.getFullYear();
                const month = String(date.getMonth() + 1).padStart(2, '0');
                const day = String(date.getDate()).padStart(2, '0');
                return `${year}-${month}-${day}`;
            };

            const todayStr = formatDate(today);
            const threeDaysLaterStr = formatDate(threeDaysLater);
            const sevenDaysLaterStr = formatDate(sevenDaysLater);

            switch (params.status) {
                case 'OVERDUE':
                    mappedData = mappedData.filter(o => o.deliveryDate < todayStr);
                    break;
                case 'WARNING_3DAYS':
                    mappedData = mappedData.filter(o =>
                        o.deliveryDate >= todayStr && o.deliveryDate <= threeDaysLaterStr
                    );
                    break;
                case 'WARNING_7DAYS':
                    mappedData = mappedData.filter(o =>
                        o.deliveryDate >= todayStr && o.deliveryDate <= sevenDaysLaterStr
                    );
                    break;
                default:
                    break;
            }
        }

        // 日期筛选（本地）
        if (params.dateFrom) {
            mappedData = mappedData.filter(o => o.deliveryDate >= params.dateFrom);
        }
        if (params.dateTo) {
            mappedData = mappedData.filter(o => o.deliveryDate <= params.dateTo);
        }

        // 缓存所有数据
        allData = mappedData;

        // 分页
        const total = mappedData.length;
        const totalPages = Math.ceil(total / size);
        const start = (page - 1) * size;
        const pageData = mappedData.slice(start, start + size);

        return {
            total: total,
            totalPages: totalPages,
            page: page,
            size: size,
            data: pageData
        };
    } catch (error) {
        console.error('❌ 请求订单数据失败:', error);
        return { total: 0, totalPages: 0, page: 1, size: size, data: [] };
    }
}

/**
 * 根据当前筛选的数据计算统计值
 */
function calculateStats(data) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const threeDaysLater = new Date(today);
    threeDaysLater.setDate(threeDaysLater.getDate() + 3);

    const sevenDaysLater = new Date(today);
    sevenDaysLater.setDate(sevenDaysLater.getDate() + 7);

    const formatDate = (date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const todayStr = formatDate(today);
    const threeDaysLaterStr = formatDate(threeDaysLater);
    const sevenDaysLaterStr = formatDate(sevenDaysLater);

    let pending = 0;
    let overdue = 0;
    let within3Days = 0;
    let within7Days = 0;

    data.forEach(item => {
        pending++;

        if (item.deliveryDate < todayStr) {
            overdue++;
        }

        if (item.deliveryDate >= todayStr && item.deliveryDate <= threeDaysLaterStr) {
            within3Days++;
        }

        if (item.deliveryDate >= todayStr && item.deliveryDate <= sevenDaysLaterStr) {
            within7Days++;
        }
    });

    return {
        pending: pending,
        overdue: overdue,
        within3Days: within3Days,
        within7Days: within7Days
    };
}

// ==================== 渲染函数 ====================

/**
 * 更新头部时间显示
 */
function updateHeaderTime(timeStr) {
    const timeElement = document.querySelector('.header-time');
    if (timeElement) {
        timeElement.textContent = `数据更新时间：${timeStr}`;
    }
}

/**
 * 渲染统计卡片
 */
function renderStats(stats) {
    document.getElementById('stat-pending').textContent = stats.pending;
    document.getElementById('stat-overdue').textContent = stats.overdue;
    document.getElementById('stat-3days').textContent = stats.within3Days;
    document.getElementById('stat-7days').textContent = stats.within7Days;
}

/**
 * 渲染表格
 */
function renderTable(result) {
    const { total, totalPages, page, data } = result;
    filteredData = data;

    document.getElementById('table-count').textContent = `共 ${total} 条`;
    document.getElementById('page-info').textContent = `共 ${total} 条，第 ${page}/${Math.max(1, totalPages)} 页`;

    const container = document.getElementById('table-container');

    if (data.length === 0) {
        container.innerHTML = '<div class="empty">暂无数据</div>';
        renderPagination(0, 0);
        return;
    }

    let html = `
        <div class="table-wrapper">
        <table>
            <thead>
                <tr>
                    <th>销售订单</th>
                    <th>客户</th>
                    <th>产品</th>
                    <th style="text-align:right">订单数量</th>
                    <th style="text-align:right">发货数量</th>
                    <th>发货日期</th>
                    <th>交期状态</th>
                    <th>状态描述</th>
                    <th>业务员</th>
                    <th>操作</th>
                </tr>
            </thead>
            <tbody>
    `;

    data.forEach(row => {
        const isNormal = row.deliveryStatus === 'NORMAL';
        const colorStyle = isNormal ? '#1890ff' : '#ff4d4f';
        const statusTagClass = isNormal ? 'status-tag-normal' : 'status-tag-overdue';
        const rowClass = isNormal ? 'row-normal' : 'row-overdue';

        let docNoDisplay = row.docNo;
        let customerDisplay = row.customer;
        let salespersonDisplay = row.salesperson;

        if (searchParams.keyword) {
            const kw = searchParams.keyword.trim();
            const regex = new RegExp(`(${kw})`, 'gi');
            docNoDisplay = row.docNo.replace(regex, '<mark>$1</mark>');
            customerDisplay = row.customer.replace(regex, '<mark>$1</mark>');
            salespersonDisplay = row.salesperson.replace(regex, '<mark>$1</mark>');
        }

        html += `
            <tr class="${rowClass}">
                <td>
                    <div class="po-code">${docNoDisplay}</div>
                </td>
                <td>${customerDisplay}</td>
                <td>
                    <div class="material-name">${row.productName}</div>
                </td>
                <td style="text-align:right">${row.qty}</td>
                <td style="text-align:right">${row.quantityShipped}</td>
                <td class="${isNormal ? 'delivery-date-normal' : 'delivery-date-overdue'}">${row.deliveryDate}</td>
                <td>
                    <span class="${isNormal ? 'status-badge-normal' : 'status-badge-overdue'}">
                        ${isNormal ? '✅ NORMAL' : '🔴 OVERDUE'}
                    </span>
                </td>
                <td>
                    <span class="status-tag ${statusTagClass}">
                        ${row.statusDesc}
                    </span>
                </td>
                <td>${salespersonDisplay}</td>
                <td><span class="detail-link" onclick="showDetail('${row.docNo}')">详情</span></td>
            </tr>
        `;
    });

    html += '</tbody></table></div>';
    container.innerHTML = html;
    renderPagination(totalPages, page);
}

/**
 * 渲染分页
 */
function renderPagination(totalPages, current) {
    const container = document.getElementById('page-buttons');
    if (totalPages <= 1) {
        container.innerHTML = '';
        return;
    }

    let html = '';
    html += `<button class="page-btn ${current === 1 ? 'disabled' : ''}" onclick="goPage(${current - 1})" ${current === 1 ? 'disabled' : ''}>‹</button>`;

    for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || (i >= current - 2 && i <= current + 2)) {
            html += `<button class="page-btn ${i === current ? 'active' : ''}" onclick="goPage(${i})">${i}</button>`;
        } else if (i === current - 3 || i === current + 3) {
            html += `<button class="page-btn disabled">...</button>`;
        }
    }

    html += `<button class="page-btn ${current === totalPages ? 'disabled' : ''}" onclick="goPage(${current + 1})" ${current === totalPages ? 'disabled' : ''}>›</button>`;

    container.innerHTML = html;
}

// ==================== 事件处理 ====================

/**
 * 初始化
 */
async function init() {
    try {
        console.log('🚀 初始化开始...');
        document.getElementById('table-container').innerHTML = '<div class="loading">数据加载中...</div>';

        // 从API加载订单列表
        const result = await fetchOrdersFromAPI(searchParams, currentPage, pageSize);
        renderTable(result);

        // 根据数据计算并渲染统计
        const stats = calculateStats(allData);
        renderStats(stats);

        console.log('✅ 初始化完成');
    } catch (error) {
        console.error('❌ 初始化失败:', error);
        document.getElementById('table-container').innerHTML = '<div class="empty">加载失败，请检查网络连接</div>';
    }
}

/**
 * 搜索处理
 */
async function handleSearch() {
    console.log('🔍 ========== 开始搜索 ==========');

    const keyword = document.getElementById('keyword').value.trim();
    const statusValue = document.getElementById('status').value;
    const supplierValue = document.getElementById('supplier').value.trim();

    console.log('📝 关键词:', keyword || '(空)');
    console.log('📝 状态值:', statusValue || '(全部)');
    console.log('📝 供应商:', supplierValue || '(空)');

    // 获取状态对应的值
    let statusParam = '';
    switch (statusValue) {
        case 'OVERDUE':
            statusParam = 'OVERDUE';
            break;
        case 'WARNING':
            const statusSelect = document.getElementById('status');
            const selectedText = statusSelect.options[statusSelect.selectedIndex].text;
            if (selectedText === '三天内到期') {
                statusParam = 'WARNING_3DAYS';
            } else if (selectedText === '七天内到期') {
                statusParam = 'WARNING_7DAYS';
            } else {
                statusParam = 'WARNING_3DAYS';
            }
            break;
        default:
            statusParam = '';
            break;
    }

    console.log('📌 状态参数:', statusParam || '(无)');

    searchParams = {
        keyword: keyword,
        supplier: supplierValue,
        status: statusParam,
        dateFrom: document.getElementById('dateFrom').value,
        dateTo: document.getElementById('dateTo').value
    };
    currentPage = 1;

    document.getElementById('table-container').innerHTML = '<div class="loading">数据加载中...</div>';
    const result = await fetchOrdersFromAPI(searchParams, currentPage, pageSize);
    renderTable(result);

    // 根据筛选后的数据计算并渲染统计
    const stats = calculateStats(allData);
    renderStats(stats);

    console.log(`✅ 搜索完成，共 ${result.total} 条记录`);
    console.log('📊 统计:', stats);
    console.log('🔍 ========== 搜索结束 ==========\n');
}

/**
 * 重置搜索
 */
async function handleReset() {
    console.log('🔄 ========== 重置搜索 ==========');

    document.getElementById('keyword').value = '';
    document.getElementById('supplier').value = '';
    document.getElementById('status').value = '';
    document.getElementById('dateFrom').value = '';
    document.getElementById('dateTo').value = '';
    searchParams = {};
    currentPage = 1;

    document.getElementById('table-container').innerHTML = '<div class="loading">数据加载中...</div>';
    const result = await fetchOrdersFromAPI(searchParams, currentPage, pageSize);
    renderTable(result);

    // 根据所有数据计算并渲染统计
    const stats = calculateStats(allData);
    renderStats(stats);

    console.log('✅ 重置完成');
}

/**
 * 翻页
 */
async function goPage(page) {
    if (page < 1) return;
    currentPage = page;

    document.getElementById('table-container').innerHTML = '<div class="loading">数据加载中...</div>';
    const result = await fetchOrdersFromAPI(searchParams, currentPage, pageSize);
    renderTable(result);
}

/**
 * 查看详情
 */
function showDetail(docNo) {
    alert(`查看销售订单详情：${docNo}\n（实际项目中跳转到详情页或打开弹窗）`);
}

// ==================== 页面加载完成后初始化 ====================
document.addEventListener('DOMContentLoaded', init);