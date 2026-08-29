from flask import Flask, jsonify, request
from flask_cors import CORS
import pyodbc
import datetime
import json
import decimal

app = Flask(__name__)
CORS(app)  # 允许跨域请求

# 数据库连接配置
DB_CONFIG = {
    'server': '192.168.101.245',
    'database': 'U9Data',
    'username': 'sa',
    'password': 'TiZi#40068642247',
    'driver': '{ODBC Driver 17 for SQL Server}'
}

def get_db_connection():
    """获取数据库连接"""
    try:
        conn_str = f"DRIVER={DB_CONFIG['driver']};SERVER={DB_CONFIG['server']};DATABASE={DB_CONFIG['database']};UID={DB_CONFIG['username']};PWD={DB_CONFIG['password']}"
        conn = pyodbc.connect(conn_str, timeout=30)
        return conn
    except Exception as e:
        print(f"数据库连接失败: {e}")
        return None

@app.route('/api/so/shipping-status', methods=['GET'])
def get_shipping_status():
    """
    获取销售订单发货状态
    """
    try:
        # 获取可选的查询参数
        doc_no = request.args.get('docNo', '')
        customer = request.args.get('customer', '')
        status = request.args.get('status', '')

        # SQL查询语句
        query = """
        SELECT
            t.DocNo,
            t1.Name AS 'Customer',
            t3.Name AS 'ProductName',
            t2.OrderByQtyPU AS 'Qty',
            t4.SOShipLineSumInfo_SumShipedQtyPU AS 'Quantityshipped',
            CAST(t4.DeliveryDate AS DATE) AS 'DeliveryDate',
            -- 交期状态
            CASE 
                WHEN CAST(t4.DeliveryDate AS DATE) >= CAST(GETDATE() AS DATE) THEN 'NORMAL'
                ELSE 'OVERDUE'
            END AS DeliveryStatus,
            -- 状态描述
            CASE 
                WHEN CAST(t4.DeliveryDate AS DATE) >= CAST(GETDATE() AS DATE) 
                    THEN '还有' + CAST(DATEDIFF(DAY, CAST(GETDATE() AS DATE), CAST(t4.DeliveryDate AS DATE)) AS VARCHAR) + '天到期'
                ELSE '已延期' + CAST(DATEDIFF(DAY, CAST(t4.DeliveryDate AS DATE), CAST(GETDATE() AS DATE)) AS VARCHAR) + '天'
            END AS StatusDesc,
            t5.Name AS 'salesperson'
        FROM SM_SO t 
        LEFT JOIN CBO_Customer_Trl t1 ON t1.ID = t.OrderBy_Customer
        LEFT JOIN SM_SOLine t2 ON t.ID = t2.SO
        LEFT JOIN CBO_ItemMaster t3 ON t3.ID = t2.ItemInfo_ItemID
        LEFT JOIN SM_SOShipline t4 ON t2.ID = t4.SOLine
        LEFT JOIN CBO_Operators_Trl t5 ON t5.ID = t.Seller
        WHERE t.Status != 4 AND t.Status != 5 AND t.Status != 6 
            AND t2.OrderByQtyPU != t4.SOShipLineSumInfo_SumShipedQtyPU
        """

        # 添加条件筛选
        where_clause = []
        params = []

        if doc_no:
            where_clause.append("t.DocNo LIKE ?")
            params.append(f"%{doc_no}%")

        if customer:
            where_clause.append("t1.Name LIKE ?")
            params.append(f"%{customer}%")

        if where_clause:
            query += " AND " + " AND ".join(where_clause)

        # 添加排序 - 按交货日期降序排列
        query += " ORDER BY CAST(t4.DeliveryDate AS DATE) DESC, t.DocNo DESC"

        # 执行查询
        conn = get_db_connection()
        if not conn:
            return jsonify({
                'success': False,
                'message': '数据库连接失败'
            }), 500

        cursor = conn.cursor()
        cursor.execute(query, params)

        # 获取列名
        columns = [column[0] for column in cursor.description]

        # 获取数据
        rows = cursor.fetchall()

        # 转换数据为字典列表
        result = []
        for row in rows:
            row_dict = {}
            for i, col in enumerate(columns):
                value = row[i]
                # 处理日期类型
                if isinstance(value, datetime.date):
                    value = value.strftime('%Y-%m-%d')
                # 处理其他特殊类型
                elif isinstance(value, datetime.datetime):
                    value = value.strftime('%Y-%m-%d %H:%M:%S')
                # 处理Decimal类型
                elif isinstance(value, decimal.Decimal):
                    value = float(value)
                row_dict[col] = value
            result.append(row_dict)

        cursor.close()
        conn.close()

        # 如果有 status 参数，在应用层过滤
        if status:
            status_upper = status.upper()
            if status_upper in ['NORMAL', 'OVERDUE']:
                result = [r for r in result if r.get('DeliveryStatus', '') == status_upper]

        # 获取当前服务器时间作为数据更新时间
        server_time = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

        return jsonify({
            'success': True,
            'data': result,
            'total': len(result),
            'updateTime': server_time  # 添加更新时间
        })

    except Exception as e:
        print(f"查询出错: {e}")
        return jsonify({
            'success': False,
            'message': f'查询失败: {str(e)}'
        }), 500


@app.route('/api/so/shipping-status/<doc_no>', methods=['GET'])
def get_shipping_status_by_doc(doc_no):
    """根据单据编号获取发货状态"""
    try:
        query = """
        SELECT
            t.DocNo,
            t1.Name AS 'Customer',
            t3.Name AS 'ProductName',
            t2.OrderByQtyPU AS 'Qty',
            t4.SOShipLineSumInfo_SumShipedQtyPU AS 'Quantityshipped',
            CAST(t4.DeliveryDate AS DATE) AS 'DeliveryDate',
            CASE 
                WHEN CAST(t4.DeliveryDate AS DATE) >= CAST(GETDATE() AS DATE) THEN 'NORMAL'
                ELSE 'OVERDUE'
            END AS DeliveryStatus,
            CASE 
                WHEN CAST(t4.DeliveryDate AS DATE) >= CAST(GETDATE() AS DATE) 
                    THEN '还有' + CAST(DATEDIFF(DAY, CAST(GETDATE() AS DATE), CAST(t4.DeliveryDate AS DATE)) AS VARCHAR) + '天到期'
                ELSE '已延期' + CAST(DATEDIFF(DAY, CAST(t4.DeliveryDate AS DATE), CAST(GETDATE() AS DATE)) AS VARCHAR) + '天'
            END AS StatusDesc,
            t5.Name AS 'salesperson'
        FROM SM_SO t 
        LEFT JOIN CBO_Customer_Trl t1 ON t1.ID = t.OrderBy_Customer
        LEFT JOIN SM_SOLine t2 ON t.ID = t2.SO
        LEFT JOIN CBO_ItemMaster t3 ON t3.ID = t2.ItemInfo_ItemID
        LEFT JOIN SM_SOShipline t4 ON t2.ID = t4.SOLine
        LEFT JOIN CBO_Operators_Trl t5 ON t5.ID = t.Seller
        WHERE t.Status != 4 AND t.Status != 5 AND t.Status != 6 
            AND t2.OrderByQtyPU != t4.SOShipLineSumInfo_SumShipedQtyPU
            AND t.DocNo = ?
        """

        conn = get_db_connection()
        if not conn:
            return jsonify({
                'success': False,
                'message': '数据库连接失败'
            }), 500

        cursor = conn.cursor()
        cursor.execute(query, (doc_no,))

        columns = [column[0] for column in cursor.description]
        row = cursor.fetchone()

        if row:
            row_dict = {}
            for i, col in enumerate(columns):
                value = row[i]
                if isinstance(value, datetime.date):
                    value = value.strftime('%Y-%m-%d')
                elif isinstance(value, datetime.datetime):
                    value = value.strftime('%Y-%m-%d %H:%M:%S')
                elif isinstance(value, decimal.Decimal):
                    value = float(value)
                row_dict[col] = value

            cursor.close()
            conn.close()

            return jsonify({
                'success': True,
                'data': row_dict
            })
        else:
            cursor.close()
            conn.close()
            return jsonify({
                'success': False,
                'message': '未找到该单据'
            }), 404

    except Exception as e:
        print(f"查询出错: {e}")
        return jsonify({
            'success': False,
            'message': f'查询失败: {str(e)}'
        }), 500


@app.route('/api/so/shipping-status/stats', methods=['GET'])
def get_shipping_stats():
    """获取发货统计信息"""
    try:
        query = """
        SELECT 
            COUNT(*) AS Total,
            SUM(CASE WHEN CAST(t4.DeliveryDate AS DATE) >= CAST(GETDATE() AS DATE) THEN 1 ELSE 0 END) AS NormalCount,
            SUM(CASE WHEN CAST(t4.DeliveryDate AS DATE) < CAST(GETDATE() AS DATE) THEN 1 ELSE 0 END) AS OverdueCount
        FROM SM_SO t 
        LEFT JOIN SM_SOLine t2 ON t.ID = t2.SO
        LEFT JOIN SM_SOShipline t4 ON t2.ID = t4.SOLine
        WHERE t.Status != 4 AND t.Status != 5 AND t.Status != 6 
            AND t2.OrderByQtyPU != t4.SOShipLineSumInfo_SumShipedQtyPU
        """

        conn = get_db_connection()
        if not conn:
            return jsonify({
                'success': False,
                'message': '数据库连接失败'
            }), 500

        cursor = conn.cursor()
        cursor.execute(query)
        row = cursor.fetchone()

        cursor.close()
        conn.close()

        return jsonify({
            'success': True,
            'data': {
                'total': row[0] if row else 0,
                'normal': row[1] if row else 0,
                'overdue': row[2] if row else 0
            }
        })

    except Exception as e:
        print(f"查询出错: {e}")
        return jsonify({
            'success': False,
            'message': f'查询失败: {str(e)}'
        }), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)