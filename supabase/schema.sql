-- 1. 创建 teams 表
CREATE TABLE IF NOT EXISTS teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. 创建 profiles 表 (扩展 auth.users)
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT,
    team_id UUID REFERENCES teams ON DELETE SET NULL,
    role TEXT DEFAULT 'employee' CHECK (role IN ('admin', 'manager', 'employee')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. 创建 daily_reports 表
CREATE TABLE IF NOT EXISTS daily_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    report_date DATE NOT NULL DEFAULT CURRENT_DATE,
    period TEXT NOT NULL CHECK (period IN ('morning', 'afternoon')), -- 上午/下午
    -- 字段对应表单
    xianyu_account_count INTEGER DEFAULT 0,
    brush_order_count INTEGER DEFAULT 0,
    xianyu_consultation_count INTEGER DEFAULT 0,
    xiaohongshu_wechat_count INTEGER DEFAULT 0,
    daily_total_wechat_count INTEGER DEFAULT 0,
    daily_followup_count INTEGER DEFAULT 0,
    daily_revenue DECIMAL(10,2) DEFAULT 0, -- 本日实收（不含尾款）
    weekly_revenue DECIMAL(10,2) DEFAULT 0, -- 本周实收（不含尾款）
    monthly_revenue DECIMAL(10,2) DEFAULT 0, -- 本月业绩（含尾款）
    monthly_points INTEGER DEFAULT 0, -- 本月积分统计
    notes TEXT,
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, report_date, period) -- 每个用户每天只能提交上午和下午各一次
);

-- 4. 启用行级安全策略
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_reports ENABLE ROW LEVEL SECURITY;

-- 5. 创建策略
-- teams: 所有用户可读
CREATE POLICY "所有人可查看团队" ON teams
    FOR SELECT USING (true);

-- profiles: 用户只能查看自己团队的用户（或所有用户，根据角色）
CREATE POLICY "用户可查看自己团队的资料" ON profiles
    FOR SELECT USING (
        auth.uid() = id OR -- 可以查看自己的资料
        team_id IN (SELECT team_id FROM profiles WHERE id = auth.uid()) OR -- 同团队
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'manager')) -- 管理员/经理可查看所有
    );

-- profiles: 用户只能更新自己的资料
CREATE POLICY "用户只能更新自己的资料" ON profiles
    FOR UPDATE USING (auth.uid() = id);

-- daily_reports: 员工可以插入自己的报告
CREATE POLICY "员工可插入自己的报告" ON daily_reports
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- daily_reports: 用户可以查看自己团队的报告（管理员可查看所有）
CREATE POLICY "用户可查看自己团队的报告" ON daily_reports
    FOR SELECT USING (
        user_id = auth.uid() OR
        EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team_id = (SELECT team_id FROM profiles WHERE id = daily_reports.user_id)) OR
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role IN ('admin', 'manager'))
    );

-- daily_reports: 用户可以更新自己的报告（仅限当天）
CREATE POLICY "用户可更新自己的报告" ON daily_reports
    FOR UPDATE USING (auth.uid() = user_id AND report_date = CURRENT_DATE);

-- 6. 创建索引以提高查询性能
CREATE INDEX idx_daily_reports_user_id ON daily_reports(user_id);
CREATE INDEX idx_daily_reports_report_date ON daily_reports(report_date);
CREATE INDEX idx_daily_reports_team ON daily_reports(user_id, report_date);
CREATE INDEX idx_profiles_team_id ON profiles(team_id);
CREATE INDEX idx_profiles_role ON profiles(role);

-- 7. 创建函数和触发器来更新 profiles.updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON profiles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 8. 插入默认团队（如果不存在）
INSERT INTO teams (id, name, description) VALUES
    ('00000000-0000-0000-0000-000000000001', '默认团队', '默认团队') 
ON CONFLICT (name) DO NOTHING;