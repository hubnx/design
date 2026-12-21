<Frame name="Webinar banner" w={1200} h={630} flex="col" p={30} gap={18} bg="#1533A7">
  <Frame name="Session" w="fill" h="fill" flex="col" px={24} gap={18} justify="center">
    <Text name="Admission" w="fill" font="Titillium Web" weight={700} size={28} letterSpacing="10%" color="#C9F578">FREE WEBINAR ON ZOOM</Text>
    <Text name="Topic" w="fill" font="Space Grotesk" weight={700} size={84} lineHeight="105%" letterSpacing="-3%" color="#FFFFFF">How to draw a transit map</Text>
    <Text name="Date and time" w="fill" font="Titillium Web" weight={600} size={36} color="#E3ECFF">Tuesday, March 23, 2027 · 1–2 pm ET</Text>
  </Frame>
  <Frame name="Guest and booking ⇄" w="fill" h="hug" flex="row" p={20} gap={24} items="center" rounded={24} bg="#E3ECFF">
    <Ellipse name="Speaker photo?" w={108} h={108} fills={[radialGradient([['#FFF5EB', 0], ['#C6B7E6', 0.55], ['#808ECD', 1]])]} />
    <Frame name="Speaker" w="fill" h="hug" flex="col" gap={4} justify="center">
      <Text name="Presenter" w="fill" font="Space Grotesk" weight={700} size={34} color="#0F2364">Mira Shah</Text>
      <Text name="Role?" w="fill" font="Titillium Web" weight={600} size={24} color="#324683">Transit cartographer</Text>
    </Frame>
    <Frame name="Registration" w="fill" h="hug" flex="col" px={16} py={12} justify="center" rounded={12} bg="#C9F578">
      <Text name="Sign up" w="fill" textAlign="center" font="Space Grotesk" weight={700} size={26} color="#0F2364">Register at civicatlas.co/map</Text>
    </Frame>
  </Frame>
</Frame>
