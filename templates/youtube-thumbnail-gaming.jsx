<Frame name="Gaming" w={1280} h={720} flex="col" p={48} gap={32} bg="#100D26" items="center" justify="center">
  <Frame name="Lives" w="hug" h="hug" flex="row" gap={24}>
    {['#FF507C', '#514287', '#514287'].map(color => <Vector name="Heart" w={110} h={90} d="M10 0H40V10H50V20H60V10H70V0H100V10H110V40H100V50H90V60H80V70H70V80H60V90H50V80H40V70H30V60H20V50H10V40H0V10H10Z" bg={color} />)}
  </Frame>
  <Text name="Challenge" w="fill" textAlign="center" font="Bebas Neue" size={204} lineHeight="105%" color="#C1FF54">ONE HEART LEFT</Text>
  <Frame name="Boss fight" w="fill" h="hug" flex="row" gap={24} items="center">
    <Rectangle name="Left rail" w="fill" h={8} bg="#805CFF" />
    <Frame name="Round" w="hug" h="hug" flex="row" gap={24} items="center" px={32} py={12} bg="#392670">
      <Text name="Stage" font="Titillium Web" size={42} weight={900} color="#FFFFFF">FINAL BOSS</Text>
      <Text name="Attempt?" font="Titillium Web" size={42} weight={700} color="#D3C6FF">RUN 047</Text>
    </Frame>
    <Rectangle name="Right rail" w="fill" h={8} bg="#805CFF" />
  </Frame>
</Frame>
