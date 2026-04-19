// 数据查询模块
class DailyReportData {
    constructor(supabaseClient) {
        this.supabase = supabaseClient;
    }

    // 获取当前用户信息
    async getCurrentUser() {
        const { data: { user } } = await this.supabase.auth.getUser();
        return user;
    }

    // 获取当前用户资料
    async getCurrentProfile() {
        const user = await this.getCurrentUser();
        if (!user) return null;
        const { data: profile } = await this.supabase
            .from('profiles')
            .select('*, teams(name)')
            .eq('id', user.id)
            .single();
        return profile;
    }

    // 获取今日填报状态
    async getTodayReportStatus(userId = null) {
        const user = userId || (await this.getCurrentUser()).id;
        const today = new Date().toISOString().split('T')[0];
        const { data: reports } = await this.supabase
            .from('daily_reports')
            .select('period')
            .eq('user_id', user)
            .eq('report_date', today);
        return {
            morning: reports?.some(r => r.period === 'morning') || false,
            afternoon: reports?.some(r => r.period === 'afternoon') || false
        };
    }

    // 获取本周数据（从周一开始）
    async getWeekData(userId = null, year = null, week = null) {
        const user = userId || (await this.getCurrentUser()).id;
        const now = new Date();
        const currentYear = year || now.getFullYear();
        const currentWeek = week || this.getWeekNumber(now);
        
        // 计算本周的周一
        const monday = this.getDateOfISOWeek(currentYear, currentWeek);
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);
        
        const mondayStr = monday.toISOString().split('T')[0];
        const sundayStr = sunday.toISOString().split('T')[0];
        
        const { data: reports } = await this.supabase
            .from('daily_reports')
            .select('*')
            .eq('user_id', user)
            .gte('report_date', mondayStr)
            .lte('report_date', sundayStr)
            .order('report_date', { ascending: true });
        
        return {
            startDate: mondayStr,
            endDate: sundayStr,
            reports: reports || []
        };
    }

    // 获取本月数据
    async getMonthData(userId = null, year = null, month = null) {
        const user = userId || (await this.getCurrentUser()).id;
        const now = new Date();
        const currentYear = year || now.getFullYear();
        const currentMonth = month || now.getMonth() + 1;
        
        const startDate = `${currentYear}-${currentMonth.toString().padStart(2, '0')}-01`;
        const endDate = new Date(currentYear, currentMonth, 0).toISOString().split('T')[0];
        
        const { data: reports } = await this.supabase
            .from('daily_reports')
            .select('*')
            .eq('user_id', user)
            .gte('report_date', startDate)
            .lte('report_date', endDate)
            .order('report_date', { ascending: true });
        
        return {
            startDate,
            endDate,
            reports: reports || []
        };
    }

    // 获取历史记录（分页）
    async getHistory(userId = null, startDate = null, endDate = null, period = 'all', page = 1, pageSize = 10) {
        const user = userId || (await this.getCurrentUser()).id;
        
        let query = this.supabase
            .from('daily_reports')
            .select('*', { count: 'exact' })
            .eq('user_id', user)
            .order('report_date', { ascending: false })
            .order('period', { ascending: false });
        
        if (startDate) query = query.gte('report_date', startDate);
        if (endDate) query = query.lte('report_date', endDate);
        if (period !== 'all') query = query.eq('period', period);
        
        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;
        query = query.range(from, to);
        
        const { data: reports, count, error } = await query;
        if (error) throw error;
        
        return {
            reports: reports || [],
            total: count || 0,
            page,
            pageSize
        };
    }

    // 管理员：获取团队列表
    async getTeams() {
        const { data: teams, error } = await this.supabase
            .from('teams')
            .select('*')
            .order('name');
        if (error) throw error;
        return teams || [];
    }

    // 管理员：获取所有用户资料
    async getAllProfiles() {
        const { data: profiles, error } = await this.supabase
            .from('profiles')
            .select('*, teams(name)')
            .order('full_name');
        if (error) throw error;
        return profiles || [];
    }

    // 管理员：获取所有日报（分页）
    async getAllReports(startDate = null, endDate = null, teamId = null, page = 1, pageSize = 20) {
        let query = this.supabase
            .from('daily_reports')
            .select('*, profiles!inner(full_name, team_id, teams(name))', { count: 'exact' })
            .order('submitted_at', { ascending: false });
        
        if (startDate) query = query.gte('report_date', startDate);
        if (endDate) query = query.lte('report_date', endDate);
        if (teamId) query = query.eq('profiles.team_id', teamId);
        
        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;
        query = query.range(from, to);
        
        const { data: reports, count, error } = await query;
        if (error) throw error;
        
        return {
            reports: reports || [],
            total: count || 0,
            page,
            pageSize
        };
    }

    // 管理员：获取团队收入对比
    async getTeamRevenueComparison(startDate = null, endDate = null) {
        // 这里需要根据实际需求编写复杂的查询
        // 暂时返回示例数据
        return [
            { teamName: '团队A', revenue: 450000 },
            { teamName: '团队B', revenue: 320000 },
            { teamName: '团队C', revenue: 280000 },
            { teamName: '团队D', revenue: 520000 }
        ];
    }

    // 工具函数：获取一年中的第几周
    getWeekNumber(date) {
        const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
        const dayNum = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    }

    // 工具函数：根据年份和周数获取该周周一的日期
    getDateOfISOWeek(year, week) {
        const simple = new Date(year, 0, 1 + (week - 1) * 7);
        const dow = simple.getDay();
        const ISOweekStart = simple;
        if (dow <= 4)
            ISOweekStart.setDate(simple.getDate() - simple.getDay() + 1);
        else
            ISOweekStart.setDate(simple.getDate() + 8 - simple.getDay());
        return ISOweekStart;
    }
}

// 创建全局实例
window.DailyReportData = DailyReportData;