const publicSafetyGuide = {
  date:'2025 年 9 月 3 日',
  sections:[
    {title:'出車前',lines:['確認油量與車況，提醒乘客繫好安全帶。','留意車道動線與警示聲，慢速進出。']},
    {title:'事故處理',lines:[
      '如有人受傷，立即撥打 119 叫救護車，並撥打 110 報案。若無人受傷，請直接撥打 110 報案。',
      '請通知主責同工，並依警方事故處理程序辦理。'
    ]},
    {title:'上下車與還車',lines:['請安排乘客在安全地點上下車，避開車道。','需要查看接送資訊時，請先停妥車。']}
  ]
};
const safetyGuide = assets.privateSafetyGuide || publicSafetyGuide;
