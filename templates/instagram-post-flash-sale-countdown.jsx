<Frame name="Flash sale countdown" w={1080} h={1080} flex="col" gap={36} p={54} bg="#FF5837">
  <Frame name="Masthead" w="fill" h="hug" flex="row" items="center" gap={20}>
    <Vector name="Speed stripes?" w={118} h={42} bg="#191716" d="M0 42L24 0H50L26 42Z M34 42L58 0H84L60 42Z M68 42L92 0H118L94 42Z" />
    <Text name="Shop" w="fill" size={44} font="Space Grotesk" weight={700} letterSpacing="-4%" color="#191716">Relay Running</Text>
    <Text name="Sale" size={32} font="Space Grotesk" weight={700} letterSpacing="8%" color="#191716">FLASH SALE ENDS IN</Text>
  </Frame>
  <Frame name="Last call ⇄" w="fill" h="fill" flex="col" gap={36}>
    <Frame name="Time remaining" w="fill" h="fill" flex="row" items="center" gap={22}>
      <Frame name="Hours" w="fill" h="fill" flex="col" justify="center" gap={8} rounded={32} bg="#191716">
        <Text name="Hour count" w="fill" textAlign="center" size={332} font="Bebas Neue" lineHeight="95%" color="#FFF6E4">06</Text>
        <Text name="Hours label" w="fill" textAlign="center" size={32} font="Space Grotesk" weight={700} letterSpacing="12%" color="#FF876A">HOURS</Text>
      </Frame>
      <Frame name="Separator?" w="hug" h="hug" flex="col" gap={58}>
        <Ellipse name="Upper dot" w={38} h={38} bg="#191716" />
        <Ellipse name="Lower dot" w={38} h={38} bg="#191716" />
      </Frame>
      <Frame name="Minutes" w="fill" h="fill" flex="col" justify="center" gap={8} rounded={32} bg="#191716">
        <Text name="Minute count" w="fill" textAlign="center" size={332} font="Bebas Neue" lineHeight="95%" color="#FFF6E4">30</Text>
        <Text name="Minutes label" w="fill" textAlign="center" size={32} font="Space Grotesk" weight={700} letterSpacing="12%" color="#FF876A">MINUTES</Text>
      </Frame>
    </Frame>
    <Frame name="Offer" w="fill" h="hug" flex="col" justify="center" gap={12}>
      <Text name="Discount" w="fill" size={124} font="Bebas Neue" lineHeight="100%" color="#191716">30% off all trainers</Text>
      <Text name="Deadline" w="fill" size={44} font="Space Grotesk" weight={600} color="#191716">Ends 9 pm GMT on 16 January</Text>
      <Text name="How to buy" w="fill" size={36} font="Space Grotesk" weight={500} color="#191716">Shop via the link in bio with code LAPS30</Text>
    </Frame>
  </Frame>
</Frame>
