-- All fixtures are synthetic. Existing TEST records win if the seed is run again.
INSERT OR IGNORE INTO catalog(id,payload) VALUES(1,
  '{"revision":"fixture-catalog","categories":[{"id":"mock-cat","name":"แอพพรีเมี่ยม"}],"apps":[{"id":"mock-app","categoryId":"mock-cat","name":"แอปจำลอง"}],"packages":[{"id":"mock-pkg","appId":"mock-app","name":"แพ็กเกจจำลอง","groupName":"ทดสอบ","price":42,"inStock":true}],"promotions":{"combos":[{"id":"mock-combo","name":"โปรโมชันทดสอบ","packageIds":["mock-pkg"],"price":35}]},"settings":{"workerNotifyUrl":"","sheetBackupUrl":"","sheetAppsScriptUrl":""}}');
INSERT OR IGNORE INTO shop_package_costs(package_id,cost) VALUES('mock-pkg',12);
INSERT OR IGNORE INTO shop_feature_config(key,value) VALUES('points_v2',
  '{"enabled":true,"categoryCardMap":{"แอพพรีเมี่ยม":"premium"},"categoryEarnPoints":{"แอพพรีเมี่ยม":1}}');
INSERT OR IGNORE INTO orders(id,payload) VALUES('DEMO-PAID',
  '{"id":"DEMO-PAID","status":"COMPLETED","source":"WEBSITE","total":42,"items":[{"id":"mock-pkg","appId":"mock-app","name":"แพ็กเกจจำลอง","price":42,"qty":1}],"revision":"fixture-order","customerRequirements":{"0":{"note":"ข้อมูลจำลองสำหรับหน้าดูสลิป"}}}');
INSERT OR IGNORE INTO ws429_analytics(bucket,category_id,count) VALUES(strftime('%Y-%m-%dT%H:00:00Z','now'),'',4);
INSERT OR IGNORE INTO ws429_analytics(bucket,category_id,count) VALUES(strftime('%Y-%m-%dT%H:00:00Z','now'),'mock-cat',2);
