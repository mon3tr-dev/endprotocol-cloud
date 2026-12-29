-- 角色/账号头像 URL：优先来自客户端上传的森空岛头像；旧数据由浏览器端解析后回写。
ALTER TABLE role_index ADD COLUMN avatar TEXT;
