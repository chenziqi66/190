// 全局状态
let currentDatasetId = null;
let currentDatasetName = null;
let currentPage = 1;
let currentColumns = [];
let currentChartConfig = {};

// 初始化
document.addEventListener('DOMContentLoaded', function() {
    loadDatasets();
    setupDragAndDrop();
});

// 显示消息提示
function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');
    toastMessage.textContent = message;
    
    if (type === 'error') {
        toast.classList.remove('bg-gray-800');
        toast.classList.add('bg-red-600');
    } else if (type === 'success') {
        toast.classList.remove('bg-gray-800');
        toast.classList.add('bg-green-600');
    } else {
        toast.classList.remove('bg-red-600', 'bg-green-600');
        toast.classList.add('bg-gray-800');
    }
    
    toast.classList.remove('translate-y-20');
    setTimeout(() => {
        toast.classList.add('translate-y-20');
    }, 3000);
}

// 切换侧边栏
function showSection(sectionId) {
    // 隐藏所有section
    document.querySelectorAll('main > section').forEach(section => {
        section.classList.add('hidden');
    });
    
    // 显示目标section
    document.getElementById(sectionId).classList.remove('hidden');
    
    // 更新侧边栏激活状态
    document.querySelectorAll('.sidebar-item').forEach(item => {
        item.classList.remove('active');
    });
    event.currentTarget.classList.add('active');
    
    // 如果选择了数据集，刷新相关数据
    if (currentDatasetId) {
        if (sectionId === 'data-cleaning') {
            loadCleaningData();
        } else if (sectionId === 'visualization') {
            loadVisualizationData();
        } else if (sectionId === 'statistics') {
            loadStatisticsData();
        }
    }
}

// 设置拖拽上传
function setupDragAndDrop() {
    const dropZone = document.getElementById('drop-zone');
    
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });
    
    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });
    
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            uploadFile(files[0]);
        }
    });
}

// 处理文件上传
function handleFileUpload(event) {
    const file = event.target.files[0];
    if (file) {
        uploadFile(file);
    }
}

// 上传文件
function uploadFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    
    const progressDiv = document.getElementById('upload-progress');
    progressDiv.classList.remove('hidden');
    
    fetch('/api/upload', {
        method: 'POST',
        body: formData
    })
    .then(response => response.json())
    .then(data => {
        progressDiv.classList.add('hidden');
        
        if (data.success) {
            showToast('文件上传成功！', 'success');
            currentDatasetId = data.dataset_id;
            currentDatasetName = data.name;
            updateCurrentDatasetInfo();
            loadDatasets();
            loadDatasetPreview(data.dataset_id);
            loadDatasetOverview(data.dataset_id);
        } else {
            showToast('上传失败：' + data.error, 'error');
        }
    })
    .catch(error => {
        progressDiv.classList.add('hidden');
        showToast('上传出错：' + error.message, 'error');
    });
}

// 加载数据集列表
function loadDatasets() {
    fetch('/api/datasets')
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            renderDatasetsList(data.datasets);
        }
    })
    .catch(error => console.error('加载数据集列表失败:', error));
}

// 渲染数据集列表
function renderDatasetsList(datasets) {
    const container = document.getElementById('datasets-list');
    
    if (datasets.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-4">暂无数据集，请先上传文件</p>';
        return;
    }
    
    container.innerHTML = datasets.map(dataset => `
        <div class="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors ${currentDatasetId === dataset.id ? 'ring-2 ring-blue-500' : ''}">
            <div class="flex items-center space-x-3 cursor-pointer flex-1" onclick="selectDataset('${dataset.id}', '${dataset.name}')">
                <i class="fas fa-file-csv text-green-600 text-xl"></i>
                <div>
                    <p class="font-medium text-gray-800">${dataset.name}</p>
                    <p class="text-xs text-gray-500">${dataset.rows} 行 × ${dataset.cols} 列 | ${formatFileSize(dataset.size)}</p>
                </div>
            </div>
            <div class="flex items-center space-x-2">
                <button onclick="renameDataset('${dataset.id}', '${dataset.name}')" class="p-2 text-gray-400 hover:text-blue-600" title="重命名">
                    <i class="fas fa-edit"></i>
                </button>
                <button onclick="downloadDataset('${dataset.id}')" class="p-2 text-gray-400 hover:text-green-600" title="下载">
                    <i class="fas fa-download"></i>
                </button>
                <button onclick="deleteDataset('${dataset.id}')" class="p-2 text-gray-400 hover:text-red-600" title="删除">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        </div>
    `).join('');
}

// 选择数据集
function selectDataset(datasetId, datasetName) {
    currentDatasetId = datasetId;
    currentDatasetName = datasetName;
    currentPage = 1;
    updateCurrentDatasetInfo();
    loadDatasets(); // 刷新列表以更新选中状态
    loadDatasetPreview(datasetId);
    loadDatasetOverview(datasetId);
}

// 更新当前数据集信息
function updateCurrentDatasetInfo() {
    const nameElement = document.getElementById('current-dataset-name');
    if (currentDatasetName) {
        nameElement.textContent = currentDatasetName;
        nameElement.classList.add('text-blue-600');
    } else {
        nameElement.textContent = '未选择';
        nameElement.classList.remove('text-blue-600');
    }
}

// 加载数据预览
function loadDatasetPreview(datasetId, page = 1) {
    fetch(`/api/dataset/${datasetId}/preview?page=${page}`)
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            currentColumns = data.columns;
            renderPreviewTable(data.data, data.columns);
            document.getElementById('data-preview-section').classList.remove('hidden');
            
            // 更新分页信息
            currentPage = data.page;
            document.getElementById('page-info').textContent = `第 ${data.page} 页 / 共 ${data.total_pages} 页`;
        }
    })
    .catch(error => console.error('加载数据预览失败:', error));
}

// 渲染预览表格
function renderPreviewTable(data, columns) {
    const container = document.getElementById('preview-table');
    
    if (data.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-4">暂无数据</p>';
        return;
    }
    
    const headerHtml = columns.map(col => `<th>${col}</th>`).join('');
    const rowsHtml = data.map(row => {
        return `<tr>${columns.map(col => `<td>${row[col] !== null && row[col] !== undefined ? row[col] : '<span class="text-gray-400">NULL</span>'}</td>`).join('')}</tr>`;
    }).join('');
    
    container.innerHTML = `
        <table class="data-table">
            <thead><tr>${headerHtml}</tr></thead>
            <tbody>${rowsHtml}</tbody>
        </table>
    `;
}

// 分页
function changePage(delta) {
    if (!currentDatasetId) return;
    const newPage = currentPage + delta;
    if (newPage >= 1) {
        loadDatasetPreview(currentDatasetId, newPage);
    }
}

// 加载数据概览
function loadDatasetOverview(datasetId) {
    fetch(`/api/dataset/${datasetId}/overview`)
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            renderOverview(data);
            document.getElementById('data-overview-section').classList.remove('hidden');
            
            // 更新重复值数量
            const dupCount = document.getElementById('duplicate-count');
            if (dupCount) {
                dupCount.textContent = data.duplicates;
            }
        }
    })
    .catch(error => console.error('加载数据概览失败:', error));
}

// 渲染概览信息
function renderOverview(data) {
    const container = document.getElementById('overview-content');
    
    const statsHtml = `
        <div class="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div class="stat-card">
                <p class="text-sm opacity-80">总行数</p>
                <p class="text-2xl font-bold">${data.rows.toLocaleString()}</p>
            </div>
            <div class="stat-card from-green-500 to-green-600">
                <p class="text-sm opacity-80">总列数</p>
                <p class="text-2xl font-bold">${data.cols}</p>
            </div>
            <div class="stat-card from-yellow-500 to-yellow-600">
                <p class="text-sm opacity-80">重复行数</p>
                <p class="text-2xl font-bold">${data.duplicates}</p>
            </div>
            <div class="stat-card from-purple-500 to-purple-600">
                <p class="text-sm opacity-80">字段类型数</p>
                <p class="text-2xl font-bold">${new Set(data.columns.map(c => c.dtype)).size}</p>
            </div>
        </div>
        
        <h4 class="font-semibold mb-3">字段详情</h4>
        <div class="table-container">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>字段名</th>
                        <th>数据类型</th>
                        <th>缺失值</th>
                        <th>缺失比例</th>
                        <th>唯一值</th>
                        <th>统计信息</th>
                    </tr>
                </thead>
                <tbody>
                    ${data.columns.map(col => `
                        <tr>
                            <td class="font-medium">${col.name}</td>
                            <td><span class="px-2 py-1 bg-gray-100 rounded text-xs">${col.dtype}</span></td>
                            <td>${col.missing}</td>
                            <td>
                                <div class="flex items-center">
                                    <div class="w-16 bg-gray-200 rounded-full h-2 mr-2">
                                        <div class="bg-blue-600 h-2 rounded-full" style="width: ${col.missing_pct}%"></div>
                                    </div>
                                    <span class="text-xs">${col.missing_pct}%</span>
                                </div>
                            </td>
                            <td>${col.unique}</td>
                            <td class="text-xs">
                                ${col.min !== undefined ? `范围: ${col.min?.toFixed?.(2) ?? col.min} ~ ${col.max?.toFixed?.(2) ?? col.max}` : ''}
                                ${col.mean !== undefined ? `<br>均值: ${col.mean?.toFixed?.(2) ?? col.mean}` : ''}
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
    
    container.innerHTML = statsHtml;
}

// 删除数据集
function deleteDataset(datasetId) {
    if (!confirm('确定要删除这个数据集吗？此操作不可恢复。')) {
        return;
    }
    
    fetch(`/api/dataset/${datasetId}`, {
        method: 'DELETE'
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            showToast('数据集已删除', 'success');
            if (currentDatasetId === datasetId) {
                currentDatasetId = null;
                currentDatasetName = null;
                updateCurrentDatasetInfo();
                document.getElementById('data-preview-section').classList.add('hidden');
                document.getElementById('data-overview-section').classList.add('hidden');
            }
            loadDatasets();
        } else {
            showToast('删除失败：' + data.error, 'error');
        }
    })
    .catch(error => showToast('删除出错：' + error.message, 'error'));
}

// 重命名数据集
function renameDataset(datasetId, currentName) {
    const newName = prompt('请输入新名称:', currentName);
    if (!newName || newName === currentName) {
        return;
    }
    
    fetch(`/api/dataset/${datasetId}/rename`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ name: newName })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            showToast('重命名成功', 'success');
            if (currentDatasetId === datasetId) {
                currentDatasetName = newName;
                updateCurrentDatasetInfo();
            }
            loadDatasets();
        } else {
            showToast('重命名失败：' + data.error, 'error');
        }
    })
    .catch(error => showToast('重命名出错：' + error.message, 'error'));
}

// 下载数据集
function downloadDataset(datasetId) {
    window.open(`/api/dataset/${datasetId}/download`, '_blank');
}

// 格式化文件大小
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// ==================== 数据清洗模块 ====================

function loadCleaningData() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    // 加载列选项
    fetch(`/api/dataset/${currentDatasetId}/overview`)
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            const columns = data.columns;
            const columnOptions = columns.map(col => 
                `<option value="${col.name}">${col.name} (${col.dtype})</option>`
            ).join('');
            
            // 填充缺失值处理的选择框
            document.getElementById('missing-columns').innerHTML = columnOptions;
            
            // 填充类型转换的选择框
            document.getElementById('convert-column').innerHTML = columnOptions;
            
            // 填充字段筛选的选择框
            document.getElementById('select-columns').innerHTML = columnOptions;
            
            // 更新重复值数量
            document.getElementById('duplicate-count').textContent = data.duplicates;
        }
    });
}

// 处理缺失值
function handleMissingValues() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    const select = document.getElementById('missing-columns');
    const selectedColumns = Array.from(select.selectedOptions).map(opt => opt.value);
    
    if (selectedColumns.length === 0) {
        showToast('请至少选择一列', 'error');
        return;
    }
    
    const action = document.getElementById('missing-action').value;
    
    fetch(`/api/dataset/${currentDatasetId}/clean/missing`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            columns: selectedColumns,
            action: action
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            showToast('缺失值处理完成', 'success');
            loadDatasetPreview(currentDatasetId);
            loadDatasetOverview(currentDatasetId);
            loadDatasets();
        } else {
            showToast('处理失败：' + data.error, 'error');
        }
    })
    .catch(error => showToast('处理出错：' + error.message, 'error'));
}

// 类型转换
function convertType() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    const column = document.getElementById('convert-column').value;
    const targetType = document.getElementById('target-type').value;
    
    fetch(`/api/dataset/${currentDatasetId}/clean/convert`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            column: column,
            type: targetType
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            showToast(`类型转换成功，新类型: ${data.new_type}`, 'success');
            loadDatasetOverview(currentDatasetId);
            loadCleaningData();
        } else {
            showToast('转换失败：' + data.error, 'error');
        }
    })
    .catch(error => showToast('转换出错：' + error.message, 'error'));
}

// 删除重复值
function removeDuplicates() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    fetch(`/api/dataset/${currentDatasetId}/clean/duplicates`, {
        method: 'POST'
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            showToast(`已删除 ${data.removed} 行重复数据`, 'success');
            loadDatasetPreview(currentDatasetId);
            loadDatasetOverview(currentDatasetId);
            loadDatasets();
            loadCleaningData();
        } else {
            showToast('处理失败：' + data.error, 'error');
        }
    })
    .catch(error => showToast('处理出错：' + error.message, 'error'));
}

// 字段筛选
function selectColumns() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    const select = document.getElementById('select-columns');
    const selectedColumns = Array.from(select.selectedOptions).map(opt => opt.value);
    
    if (selectedColumns.length === 0) {
        showToast('请至少选择一列', 'error');
        return;
    }
    
    fetch(`/api/dataset/${currentDatasetId}/clean/select`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            columns: selectedColumns
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            showToast('新数据集创建成功', 'success');
            currentDatasetId = data.dataset_id;
            currentDatasetName = currentDatasetName + '_筛选';
            updateCurrentDatasetInfo();
            loadDatasets();
            loadDatasetPreview(currentDatasetId);
            loadDatasetOverview(currentDatasetId);
        } else {
            showToast('创建失败：' + data.error, 'error');
        }
    })
    .catch(error => showToast('创建出错：' + error.message, 'error'));
}

// ==================== 可视化分析模块 ====================

function loadVisualizationData() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    fetch(`/api/dataset/${currentDatasetId}/overview`)
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            const columns = data.columns;
            const allOptions = columns.map(col => 
                `<option value="${col.name}">${col.name}</option>`
            ).join('');
            
            document.getElementById('x-axis').innerHTML = allOptions;
            document.getElementById('y-axis').innerHTML = allOptions;
            document.getElementById('color-axis').innerHTML = '<option value="">无</option>' + allOptions;
        }
    });
}

// 更新轴选项（根据图表类型）
function updateAxisOptions() {
    const chartType = document.getElementById('chart-type').value;
    const yAxisSelect = document.getElementById('y-axis');
    
    // 某些图表类型不需要Y轴
    if (chartType === 'histogram' || chartType === 'pie') {
        yAxisSelect.disabled = true;
    } else {
        yAxisSelect.disabled = false;
    }
}

// 创建图表
function createChart() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    const chartType = document.getElementById('chart-type').value;
    const xColumn = document.getElementById('x-axis').value;
    const yColumn = document.getElementById('y-axis').value;
    const colorColumn = document.getElementById('color-axis').value;
    const title = document.getElementById('chart-title').value;
    
    // 保存当前配置用于导出
    currentChartConfig = {
        chart_type: chartType,
        x_column: xColumn,
        y_column: yColumn,
        color_column: colorColumn,
        title: title
    };
    
    fetch(`/api/dataset/${currentDatasetId}/visualize`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(currentChartConfig)
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            const chartDiv = document.getElementById('chart-display');
            chartDiv.innerHTML = ''; // 清空占位符
            Plotly.newPlot(chartDiv, JSON.parse(data.chart).data, JSON.parse(data.chart).layout, {
                responsive: true
            });
        } else {
            showToast('生成图表失败：' + data.error, 'error');
        }
    })
    .catch(error => showToast('生成图表出错：' + error.message, 'error'));
}

// 导出图表
function exportChart(format) {
    if (!currentDatasetId || !currentChartConfig.chart_type) {
        showToast('请先生成图表', 'error');
        return;
    }
    
    fetch(`/api/dataset/${currentDatasetId}/export_chart`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            ...currentChartConfig,
            format: format
        })
    })
    .then(response => response.blob())
    .then(blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chart.${format}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        showToast('图表导出成功', 'success');
    })
    .catch(error => showToast('导出失败：' + error.message, 'error'));
}

// ==================== 统计分析模块 ====================

function loadStatisticsData() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    fetch(`/api/dataset/${currentDatasetId}/overview`)
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            const columns = data.columns;
            const allOptions = columns.map(col => 
                `<option value="${col.name}">${col.name}</option>`
            ).join('');
            
            // 描述性统计
            document.getElementById('desc-column').innerHTML = '<option value="">查看所有数值列</option>' + allOptions;
            
            // 分组统计
            document.getElementById('groupby-column').innerHTML = allOptions;
            
            // 聚合字段只显示数值列
            const numericColumns = columns.filter(col => 
                col.dtype.includes('int') || col.dtype.includes('float') || col.dtype.includes('number')
            );
            const numericOptions = numericColumns.map(col => 
                `<option value="${col.name}">${col.name}</option>`
            ).join('');
            document.getElementById('agg-column').innerHTML = numericOptions;
            
            // 加载描述性统计
            loadDescriptiveStats();
        }
    });
}

// 切换统计标签页
function showStatTab(tabName) {
    // 隐藏所有内容
    document.querySelectorAll('.stat-content').forEach(content => {
        content.classList.add('hidden');
    });
    
    // 显示目标内容
    document.getElementById(`stat-${tabName}`).classList.remove('hidden');
    
    // 更新标签按钮状态
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    event.target.classList.add('active');
    
    // 如果切换到相关性分析，自动加载
    if (tabName === 'correlation') {
        loadCorrelationMatrix();
    }
}

// 加载描述性统计
function loadDescriptiveStats() {
    if (!currentDatasetId) return;
    
    const column = document.getElementById('desc-column').value;
    const url = column 
        ? `/api/dataset/${currentDatasetId}/statistics/descriptive?column=${column}`
        : `/api/dataset/${currentDatasetId}/statistics/descriptive`;
    
    fetch(url)
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            renderDescriptiveStats(data.statistics, column);
        } else {
            document.getElementById('descriptive-result').innerHTML = 
                `<p class="text-red-500">${data.error}</p>`;
        }
    })
    .catch(error => {
        document.getElementById('descriptive-result').innerHTML = 
            `<p class="text-red-500">加载失败：${error.message}</p>`;
    });
}

// 渲染描述性统计
function renderDescriptiveStats(stats, singleColumn) {
    const container = document.getElementById('descriptive-result');
    
    if (singleColumn) {
        // 单列统计
        const statsHtml = Object.entries(stats).map(([key, value]) => {
            const label = getStatLabel(key);
            const displayValue = typeof value === 'number' ? value.toFixed(4) : value;
            return `
                <div class="bg-gray-50 rounded-lg p-4">
                    <p class="text-sm text-gray-500">${label}</p>
                    <p class="text-xl font-bold text-gray-800">${displayValue}</p>
                </div>
            `;
        }).join('');
        
        container.innerHTML = `<div class="grid grid-cols-2 md:grid-cols-4 gap-4">${statsHtml}</div>`;
    } else {
        // 多列统计表格
        const columns = Object.keys(stats);
        const statKeys = Object.keys(stats[columns[0]]);
        
        const headerHtml = '<th>统计量</th>' + columns.map(col => `<th>${col}</th>`).join('');
        const rowsHtml = statKeys.map(key => {
            const label = getStatLabel(key);
            const valuesHtml = columns.map(col => {
                const value = stats[col][key];
                const displayValue = typeof value === 'number' ? value.toFixed(4) : value;
                return `<td>${displayValue}</td>`;
            }).join('');
            return `<tr><td class="font-medium">${label}</td>${valuesHtml}</tr>`;
        }).join('');
        
        container.innerHTML = `
            <div class="table-container">
                <table class="data-table">
                    <thead><tr>${headerHtml}</tr></thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        `;
    }
}

// 获取统计量标签
function getStatLabel(key) {
    const labels = {
        'count': '样本数',
        'mean': '平均值',
        'median': '中位数',
        'std': '标准差',
        'min': '最小值',
        'max': '最大值',
        'q25': '25%分位数',
        'q75': '75%分位数',
        'skewness': '偏度',
        'kurtosis': '峰度',
        'unique': '唯一值数',
        'top': '最常见值',
        'freq': '出现频率'
    };
    return labels[key] || key;
}

// 加载相关性矩阵
function loadCorrelationMatrix() {
    if (!currentDatasetId) return;
    
    fetch(`/api/dataset/${currentDatasetId}/statistics/correlation`)
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            renderCorrelationMatrix(data.correlation_matrix, data.columns);
        } else {
            document.getElementById('correlation-result').innerHTML = 
                `<p class="text-red-500">${data.error}</p>`;
        }
    })
    .catch(error => {
        document.getElementById('correlation-result').innerHTML = 
            `<p class="text-red-500">加载失败：${error.message}</p>`;
    });
}

// 渲染相关性矩阵
function renderCorrelationMatrix(matrix, columns) {
    const container = document.getElementById('correlation-result');
    
    const headerHtml = '<th></th>' + columns.map(col => `<th>${col}</th>`).join('');
    const rowsHtml = columns.map(col1 => {
        const cellsHtml = columns.map(col2 => {
            const value = matrix[col1][col2];
            const bgColor = getCorrelationColor(value);
            return `<td style="background-color: ${bgColor}">${value.toFixed(3)}</td>`;
        }).join('');
        return `<tr><td class="font-medium">${col1}</td>${cellsHtml}</tr>`;
    }).join('');
    
    container.innerHTML = `
        <table class="data-table">
            <thead><tr>${headerHtml}</tr></thead>
            <tbody>${rowsHtml}</tbody>
        </table>
    `;
}

// 获取相关性颜色
function getCorrelationColor(value) {
    // 从红（负相关）到白（无相关）到绿（正相关）
    if (value > 0) {
        const intensity = Math.min(255, Math.floor(value * 255));
        return `rgba(0, ${intensity}, 0, ${0.3 + value * 0.7})`;
    } else {
        const intensity = Math.min(255, Math.floor(-value * 255));
        return `rgba(${intensity}, 0, 0, ${0.3 + (-value) * 0.7})`;
    }
}

// 创建相关性热力图
function createCorrelationChart() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    // 切换到可视化页面并创建热力图
    document.querySelector('.sidebar-item:nth-child(4)').click();
    document.getElementById('chart-type').value = 'heatmap';
    setTimeout(() => {
        createChart();
    }, 100);
}

// 执行分组统计
function performGroupBy() {
    if (!currentDatasetId) {
        showToast('请先选择一个数据集', 'error');
        return;
    }
    
    const groupColumn = document.getElementById('groupby-column').value;
    const aggColumn = document.getElementById('agg-column').value;
    const aggFunc = document.getElementById('agg-func').value;
    
    fetch(`/api/dataset/${currentDatasetId}/statistics/groupby`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            group_column: groupColumn,
            agg_column: aggColumn,
            agg_func: aggFunc
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            renderGroupByResult(data.result);
        } else {
            showToast('计算失败：' + data.error, 'error');
        }
    })
    .catch(error => showToast('计算出错：' + error.message, 'error'));
}

// 渲染分组统计结果
function renderGroupByResult(result) {
    const container = document.getElementById('groupby-result');
    
    const funcLabels = {
        'mean': '平均值',
        'sum': '求和',
        'count': '计数',
        'min': '最小值',
        'max': '最大值',
        'std': '标准差'
    };
    
    const headerHtml = `
        <th>${result.group_column}</th>
        <th>${result.agg_column ? result.agg_column + ' (' + funcLabels[result.agg_func] + ')' : '计数'}</th>
    `;
    
    const rowsHtml = result.groups.map((group, index) => {
        const value = result.values[index];
        const displayValue = typeof value === 'number' ? value.toFixed(4) : value;
        return `
            <tr>
                <td class="font-medium">${group}</td>
                <td>${displayValue}</td>
            </tr>
        `;
    }).join('');
    
    container.innerHTML = `
        <div class="table-container">
            <table class="data-table">
                <thead><tr>${headerHtml}</tr></thead>
                <tbody>${rowsHtml}</tbody>
            </table>
        </div>
    `;
}