<Frame name="Boss fight" w={1280} h={720} flex="col" p={48} gap={36} bg="#A3001B">
  <Frame name="Showdown ⇄" w="fill" h="fill" flex="row" gap={40} items="center">
    <Frame name="Challenge" w="fill" h="hug" flex="col" gap={4}>
      <Text name="Stake?" w="fill" size={52} font="Titillium Web" weight={900} color="#FFFFFF">THE LAST BOSS</Text>
      <Text name="Rule" w="fill" size={290} font="Bebas Neue" lineHeight="90%" color="#FFE14D">NO HITS</Text>
    </Frame>
    <Vector name="Skull?" w={380} h={400} bg="#FFF6E5" fillRule="evenodd" d="M80 0H300V40H340V80H380V280H340V320H300V400H260V350H230V400H150V350H120V400H80V320H40V280H0V80H40V40H80Z M70 140H150V230H70Z M230 140H310V230H230Z M170 250H210V300H170Z" />
  </Frame>
  <Frame name="Health" w="fill" h="hug" flex="col" gap={14} p={28} bg="#1B0509">
    <Frame name="Health label" w="fill" h="hug" flex="row" justify="between" items="center">
      <Text name="Boss" size={44} font="Titillium Web" weight={900} color="#FFFFFF">BOSS HP: 1%</Text>
      <Text name="Attempt?" size={44} font="Titillium Web" weight={700} color="#FFE14D">TRY 112</Text>
    </Frame>
    <Frame name="Health bar?" w="fill" h={44} flex="row" p={8} bg="#FFF6E5">
      <Rectangle name="Health left" w={22} h="fill" bg="#E5002B" />
    </Frame>
  </Frame>
</Frame>
