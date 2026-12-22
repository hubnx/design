<Frame name="Top 10" w={1280} h={720} flex="col" p={44} gap={32} bg="#103561">
  <Frame name="Travel guide" w="fill" h="hug" flex="row" gap={30} items="center">
    <Frame name="Ranking" w="hug" h="hug" flex="col" px={24} py={16} rounded={12} bg="#FFCD65">
      <Text name="Count" size={80} font="Montserrat" weight={900} letterSpacing="-5%" lineHeight="105%" color="#103561">TOP 10</Text>
    </Frame>
    <Text name="Destination" w="fill" size={104} font="Lora" weight={700} letterSpacing="-4%" lineHeight="110%" color="#FFF9EA">Lisbon cafés</Text>
  </Frame>
  <Rectangle name="Café photo" w="fill" h="fill" rounded={12} fills={[linearGradient([['#6EC1E7', 0], ['#BCECEB', 0.44], ['#62C4CE', 0.62], ['#279CAA', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
  <Frame name="Trip details?" pr={160} w="fill" h="hug" flex="row" items="center" gap={24}>
    <Text name="Budget" size={32} font="Montserrat" weight={700} color="#FFF9EA">Breakfast under €8</Text>
    <Rectangle name="Rule decoration" w="fill" h={4} bg="#6698B8" />
    <Ellipse name="Sun decoration" w={32} h={32} bg="#FFCD65" />
    <Text name="Edition" size={32} font="Montserrat" weight={700} color="#FFCD65">June 2027</Text>
  </Frame>
</Frame>
