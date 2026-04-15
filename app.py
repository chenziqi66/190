from flask import Flask, request, jsonify, render_template, send_file
import pandas as pd
import numpy as np
import os
import json
import uuid
from werkzeug.utils import secure_filename
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import seaborn as sns
import plotly.express as px
import plotly.graph_objects as go
from plotly.utils import PlotlyJSONEncoder
from scipy import stats
import io
import base64

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50MB
app.config['UPLOAD_FOLDER'] = 'uploads'
app.config['DATASETS_FILE'] = 'datasets.json'

# 确保上传目录存在
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

# 数据集元数据存储
def load_datasets_meta():
    if os.path.exists(app.config['DATASETS_FILE']):
        with open(app.config['DATASETS_FILE'], 'r', encoding='utf-8') as f:
            return json.load(f)
    return {}

def save_datasets_meta(meta):
    with open(app.config['DATASETS_FILE'], 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)

def get_dataset_path(dataset_id):
    meta = load_datasets_meta()
    if dataset_id in meta:
        return os.path.join(app.config['UPLOAD_FOLDER'], meta[dataset_id]['filename'])
    return None

def load_dataset(dataset_id):
    path = get_dataset_path(dataset_id)
    if path and os.path.exists(path):
        if path.endswith('.csv'):
            return pd.read_csv(path)
        elif path.endswith(('.xlsx', '.xls')):
            return pd.read_excel(path)
    return None

def save_dataset(dataset_id, df):
    path = get_dataset_path(dataset_id)
    if path:
        if path.endswith('.csv'):
            df.to_csv(path, index=False)
        elif path.endswith(('.xlsx', '.xls')):
            df.to_excel(path, index=False)

@app.route('/')
def index():
    return render_template('index.html')

# ==================== 数据管理模块 ====================

@app.route('/api/datasets', methods=['GET'])
def list_datasets():
    meta = load_datasets_meta()
    datasets = []
    for dataset_id, info in meta.items():
        datasets.append({
            'id': dataset_id,
            'name': info['name'],
            'upload_time': info['upload_time'],
            'size': info['size'],
            'rows': info.get('rows', 0),
            'cols': info.get('cols', 0)
        })
    return jsonify({'success': True, 'datasets': datasets})

@app.route('/api/upload', methods=['POST'])
def upload_file():
    if 'file' not in request.files:
        return jsonify({'success': False, 'error': '没有文件'})
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'success': False, 'error': '文件名为空'})
    
    if file:
        filename = secure_filename(file.filename)
        dataset_id = str(uuid.uuid4())
        file_ext = os.path.splitext(filename)[1]
        saved_filename = f"{dataset_id}{file_ext}"
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], saved_filename)
        
        file.save(filepath)
        
        # 读取数据获取基本信息
        try:
            if filename.endswith('.csv'):
                df = pd.read_csv(filepath)
            elif filename.endswith(('.xlsx', '.xls')):
                df = pd.read_excel(filepath)
            else:
                return jsonify({'success': False, 'error': '不支持的文件格式'})
            
            # 保存元数据
            meta = load_datasets_meta()
            meta[dataset_id] = {
                'name': filename,
                'filename': saved_filename,
                'upload_time': pd.Timestamp.now().strftime('%Y-%m-%d %H:%M:%S'),
                'size': os.path.getsize(filepath),
                'rows': len(df),
                'cols': len(df.columns)
            }
            save_datasets_meta(meta)
            
            return jsonify({
                'success': True,
                'dataset_id': dataset_id,
                'name': filename,
                'rows': len(df),
                'cols': len(df.columns)
            })
        except Exception as e:
            return jsonify({'success': False, 'error': str(e)})
    
    return jsonify({'success': False, 'error': '上传失败'})

@app.route('/api/dataset/<dataset_id>/preview', methods=['GET'])
def preview_dataset(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    page = int(request.args.get('page', 1))
    page_size = int(request.args.get('page_size', 10))
    
    total_rows = len(df)
    total_pages = (total_rows + page_size - 1) // page_size
    
    start_idx = (page - 1) * page_size
    end_idx = min(start_idx + page_size, total_rows)
    
    preview_df = df.iloc[start_idx:end_idx]
    
    return jsonify({
        'success': True,
        'data': preview_df.to_dict('records'),
        'columns': df.columns.tolist(),
        'page': page,
        'total_pages': total_pages,
        'total_rows': total_rows
    })

@app.route('/api/dataset/<dataset_id>/overview', methods=['GET'])
def dataset_overview(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    # 字段信息
    columns_info = []
    for col in df.columns:
        col_info = {
            'name': col,
            'dtype': str(df[col].dtype),
            'missing': int(df[col].isnull().sum()),
            'missing_pct': round(df[col].isnull().sum() / len(df) * 100, 2),
            'unique': int(df[col].nunique())
        }
        
        # 根据类型添加统计信息
        if pd.api.types.is_numeric_dtype(df[col]):
            col_info.update({
                'min': float(df[col].min()) if not pd.isna(df[col].min()) else None,
                'max': float(df[col].max()) if not pd.isna(df[col].max()) else None,
                'mean': float(df[col].mean()) if not pd.isna(df[col].mean()) else None
            })
        
        columns_info.append(col_info)
    
    return jsonify({
        'success': True,
        'rows': len(df),
        'cols': len(df.columns),
        'columns': columns_info,
        'duplicates': int(df.duplicated().sum())
    })

@app.route('/api/dataset/<dataset_id>/download', methods=['GET'])
def download_dataset(dataset_id):
    path = get_dataset_path(dataset_id)
    if path and os.path.exists(path):
        meta = load_datasets_meta()
        original_name = meta.get(dataset_id, {}).get('name', 'data.csv')
        return send_file(path, as_attachment=True, download_name=original_name)
    return jsonify({'success': False, 'error': '文件不存在'})

@app.route('/api/dataset/<dataset_id>', methods=['DELETE'])
def delete_dataset(dataset_id):
    meta = load_datasets_meta()
    if dataset_id in meta:
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], meta[dataset_id]['filename'])
        if os.path.exists(filepath):
            os.remove(filepath)
        del meta[dataset_id]
        save_datasets_meta(meta)
        return jsonify({'success': True})
    return jsonify({'success': False, 'error': '数据集不存在'})

@app.route('/api/dataset/<dataset_id>/rename', methods=['POST'])
def rename_dataset(dataset_id):
    meta = load_datasets_meta()
    if dataset_id not in meta:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    data = request.json
    new_name = data.get('name', '').strip()
    if not new_name:
        return jsonify({'success': False, 'error': '名称不能为空'})
    
    meta[dataset_id]['name'] = new_name
    save_datasets_meta(meta)
    return jsonify({'success': True})

# ==================== 数据清洗模块 ====================

@app.route('/api/dataset/<dataset_id>/clean/missing', methods=['POST'])
def handle_missing_values(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    data = request.json
    action = data.get('action', 'drop')  # drop, mean, median, mode
    columns = data.get('columns', [])
    
    if not columns:
        columns = df.columns.tolist()
    
    if action == 'drop':
        df = df.dropna(subset=columns)
    elif action == 'mean':
        for col in columns:
            if pd.api.types.is_numeric_dtype(df[col]):
                df[col] = df[col].fillna(df[col].mean())
    elif action == 'median':
        for col in columns:
            if pd.api.types.is_numeric_dtype(df[col]):
                df[col] = df[col].fillna(df[col].median())
    elif action == 'mode':
        for col in columns:
            mode_val = df[col].mode()
            if len(mode_val) > 0:
                df[col] = df[col].fillna(mode_val[0])
    
    save_dataset(dataset_id, df)
    
    # 更新元数据
    meta = load_datasets_meta()
    meta[dataset_id]['rows'] = len(df)
    save_datasets_meta(meta)
    
    return jsonify({'success': True, 'rows': len(df)})

@app.route('/api/dataset/<dataset_id>/clean/convert', methods=['POST'])
def convert_type(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    data = request.json
    column = data.get('column')
    target_type = data.get('type')  # numeric, datetime, text
    
    if column not in df.columns:
        return jsonify({'success': False, 'error': '列不存在'})
    
    try:
        if target_type == 'numeric':
            df[column] = pd.to_numeric(df[column], errors='coerce')
        elif target_type == 'datetime':
            df[column] = pd.to_datetime(df[column], errors='coerce')
        elif target_type == 'text':
            df[column] = df[column].astype(str)
        
        save_dataset(dataset_id, df)
        return jsonify({'success': True, 'new_type': str(df[column].dtype)})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

@app.route('/api/dataset/<dataset_id>/clean/duplicates', methods=['POST'])
def remove_duplicates(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    before_count = len(df)
    df = df.drop_duplicates()
    after_count = len(df)
    
    save_dataset(dataset_id, df)
    
    # 更新元数据
    meta = load_datasets_meta()
    meta[dataset_id]['rows'] = len(df)
    save_datasets_meta(meta)
    
    return jsonify({
        'success': True,
        'removed': before_count - after_count,
        'rows': after_count
    })

@app.route('/api/dataset/<dataset_id>/clean/select', methods=['POST'])
def select_columns(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    data = request.json
    columns = data.get('columns', [])
    
    if not columns:
        return jsonify({'success': False, 'error': '至少选择一个列'})
    
    # 创建新的数据集
    new_df = df[columns].copy()
    new_dataset_id = str(uuid.uuid4())
    
    # 保存新数据集
    new_filename = f"{new_dataset_id}.csv"
    new_filepath = os.path.join(app.config['UPLOAD_FOLDER'], new_filename)
    new_df.to_csv(new_filepath, index=False)
    
    # 保存元数据
    meta = load_datasets_meta()
    original_name = meta.get(dataset_id, {}).get('name', 'data')
    meta[new_dataset_id] = {
        'name': f"{original_name}_筛选.csv",
        'filename': new_filename,
        'upload_time': pd.Timestamp.now().strftime('%Y-%m-%d %H:%M:%S'),
        'size': os.path.getsize(new_filepath),
        'rows': len(new_df),
        'cols': len(new_df.columns)
    }
    save_datasets_meta(meta)
    
    return jsonify({
        'success': True,
        'dataset_id': new_dataset_id,
        'rows': len(new_df),
        'cols': len(new_df.columns)
    })

# ==================== 可视化分析模块 ====================

@app.route('/api/dataset/<dataset_id>/visualize', methods=['POST'])
def create_visualization(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    data = request.json
    chart_type = data.get('chart_type', 'scatter')  # scatter, line, bar, histogram, box, pie, heatmap
    x_column = data.get('x_column')
    y_column = data.get('y_column')
    color_column = data.get('color_column')
    title = data.get('title', '')
    
    try:
        fig = None
        
        if chart_type == 'scatter':
            if x_column and y_column:
                fig = px.scatter(df, x=x_column, y=y_column, color=color_column, title=title)
        elif chart_type == 'line':
            if x_column and y_column:
                fig = px.line(df, x=x_column, y=y_column, color=color_column, title=title)
        elif chart_type == 'bar':
            if x_column and y_column:
                fig = px.bar(df, x=x_column, y=y_column, color=color_column, title=title)
            elif x_column:
                counts = df[x_column].value_counts()
                fig = px.bar(x=counts.index, y=counts.values, title=title or f'{x_column} 分布')
        elif chart_type == 'histogram':
            if x_column:
                fig = px.histogram(df, x=x_column, color=color_column, title=title)
        elif chart_type == 'box':
            if x_column and y_column:
                fig = px.box(df, x=x_column, y=y_column, title=title)
            elif y_column:
                fig = px.box(df, y=y_column, title=title)
        elif chart_type == 'pie':
            if x_column:
                counts = df[x_column].value_counts()
                fig = px.pie(values=counts.values, names=counts.index, title=title)
        elif chart_type == 'heatmap':
            # 选择数值列计算相关性
            numeric_df = df.select_dtypes(include=[np.number])
            if len(numeric_df.columns) >= 2:
                corr_matrix = numeric_df.corr()
                fig = px.imshow(corr_matrix, text_auto=True, aspect="auto", title=title or '相关性热力图')
        
        if fig is None:
            return jsonify({'success': False, 'error': '无法创建图表，请检查参数'})
        
        # 更新布局
        fig.update_layout(
            title_x=0.5,
            plot_bgcolor='rgba(240,240,240,0.8)',
            paper_bgcolor='rgba(0,0,0,0)',
            font=dict(size=12)
        )
        
        graph_json = json.dumps(fig, cls=PlotlyJSONEncoder)
        return jsonify({'success': True, 'chart': graph_json})
    
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

@app.route('/api/dataset/<dataset_id>/export_chart', methods=['POST'])
def export_chart(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    data = request.json
    chart_type = data.get('chart_type', 'scatter')
    x_column = data.get('x_column')
    y_column = data.get('y_column')
    color_column = data.get('color_column')
    title = data.get('title', '')
    format_type = data.get('format', 'png')  # png, svg
    
    try:
        plt.figure(figsize=(10, 6))
        
        if chart_type == 'scatter':
            if color_column and color_column in df.columns:
                sns.scatterplot(data=df, x=x_column, y=y_column, hue=color_column)
            else:
                sns.scatterplot(data=df, x=x_column, y=y_column)
        elif chart_type == 'line':
            if color_column and color_column in df.columns:
                sns.lineplot(data=df, x=x_column, y=y_column, hue=color_column)
            else:
                sns.lineplot(data=df, x=x_column, y=y_column)
        elif chart_type == 'bar':
            if x_column and y_column:
                sns.barplot(data=df, x=x_column, y=y_column)
            elif x_column:
                df[x_column].value_counts().plot(kind='bar')
        elif chart_type == 'histogram':
            sns.histplot(data=df, x=x_column, hue=color_column, multiple="stack")
        elif chart_type == 'box':
            if x_column and y_column:
                sns.boxplot(data=df, x=x_column, y=y_column)
            elif y_column:
                sns.boxplot(data=df, y=y_column)
        elif chart_type == 'heatmap':
            numeric_df = df.select_dtypes(include=[np.number])
            sns.heatmap(numeric_df.corr(), annot=True, cmap='coolwarm', center=0)
        
        plt.title(title)
        plt.tight_layout()
        
        buf = io.BytesIO()
        if format_type == 'svg':
            plt.savefig(buf, format='svg', bbox_inches='tight')
        else:
            plt.savefig(buf, format='png', bbox_inches='tight', dpi=150)
        buf.seek(0)
        
        return send_file(
            buf,
            mimetype=f'image/{format_type}',
            as_attachment=True,
            download_name=f'chart.{format_type}'
        )
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})
    finally:
        plt.close()

# ==================== 统计分析模块 ====================

@app.route('/api/dataset/<dataset_id>/statistics/descriptive', methods=['GET'])
def descriptive_statistics(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    column = request.args.get('column')
    
    if column:
        if column not in df.columns:
            return jsonify({'success': False, 'error': '列不存在'})
        
        col_data = df[column].dropna()
        
        if pd.api.types.is_numeric_dtype(df[column]):
            stats_dict = {
                'count': int(col_data.count()),
                'mean': float(col_data.mean()),
                'median': float(col_data.median()),
                'std': float(col_data.std()),
                'min': float(col_data.min()),
                'max': float(col_data.max()),
                'q25': float(col_data.quantile(0.25)),
                'q75': float(col_data.quantile(0.75)),
                'skewness': float(col_data.skew()),
                'kurtosis': float(col_data.kurtosis())
            }
        else:
            stats_dict = {
                'count': int(col_data.count()),
                'unique': int(col_data.nunique()),
                'top': str(col_data.mode()[0]) if len(col_data.mode()) > 0 else None,
                'freq': int(col_data.value_counts().iloc[0]) if len(col_data.value_counts()) > 0 else 0
            }
        
        return jsonify({'success': True, 'statistics': stats_dict, 'column': column})
    else:
        # 返回所有数值列的描述性统计
        numeric_df = df.select_dtypes(include=[np.number])
        if len(numeric_df.columns) == 0:
            return jsonify({'success': False, 'error': '没有数值列'})
        
        desc = numeric_df.describe()
        stats_dict = {}
        for col in numeric_df.columns:
            stats_dict[col] = {
                'count': int(desc.loc['count', col]),
                'mean': float(desc.loc['mean', col]),
                'std': float(desc.loc['std', col]),
                'min': float(desc.loc['min', col]),
                'q25': float(desc.loc['25%', col]),
                'median': float(desc.loc['50%', col]),
                'q75': float(desc.loc['75%', col]),
                'max': float(desc.loc['max', col])
            }
        
        return jsonify({'success': True, 'statistics': stats_dict})

@app.route('/api/dataset/<dataset_id>/statistics/correlation', methods=['GET'])
def correlation_analysis(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    numeric_df = df.select_dtypes(include=[np.number])
    
    if len(numeric_df.columns) < 2:
        return jsonify({'success': False, 'error': '需要至少2个数值列'})
    
    corr_matrix = numeric_df.corr()
    
    # 转换为字典格式
    corr_dict = {}
    for col1 in corr_matrix.columns:
        corr_dict[col1] = {}
        for col2 in corr_matrix.columns:
            corr_dict[col1][col2] = float(corr_matrix.loc[col1, col2])
    
    return jsonify({
        'success': True,
        'correlation_matrix': corr_dict,
        'columns': numeric_df.columns.tolist()
    })

@app.route('/api/dataset/<dataset_id>/statistics/groupby', methods=['POST'])
def groupby_statistics(dataset_id):
    df = load_dataset(dataset_id)
    if df is None:
        return jsonify({'success': False, 'error': '数据集不存在'})
    
    data = request.json
    group_column = data.get('group_column')
    agg_column = data.get('agg_column')
    agg_func = data.get('agg_func', 'mean')  # mean, sum, count, min, max, std
    
    if group_column not in df.columns:
        return jsonify({'success': False, 'error': '分组列不存在'})
    
    if agg_column and agg_column not in df.columns:
        return jsonify({'success': False, 'error': '聚合列不存在'})
    
    try:
        if agg_column:
            if agg_func == 'mean':
                result = df.groupby(group_column)[agg_column].mean()
            elif agg_func == 'sum':
                result = df.groupby(group_column)[agg_column].sum()
            elif agg_func == 'count':
                result = df.groupby(group_column)[agg_column].count()
            elif agg_func == 'min':
                result = df.groupby(group_column)[agg_column].min()
            elif agg_func == 'max':
                result = df.groupby(group_column)[agg_column].max()
            elif agg_func == 'std':
                result = df.groupby(group_column)[agg_column].std()
            else:
                result = df.groupby(group_column)[agg_column].mean()
        else:
            result = df.groupby(group_column).size()
        
        result_dict = {
            'groups': result.index.tolist(),
            'values': result.values.tolist(),
            'group_column': group_column,
            'agg_column': agg_column,
            'agg_func': agg_func
        }
        
        return jsonify({'success': True, 'result': result_dict})
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)})

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)