<Frame name="Grand opening" w={816} h={1056} flex="col" p={28} bg="#A92B1E">
  <Frame name="Poster ⇄" w="fill" h="fill" flex="col" bg="#FFF0CD">
    <Frame name="Invitation" w="fill" h="fill" flex="col" items="center" justify="center" gap={18} p={24}>
      <Text name="Coffee shop" w="fill" textAlign="center" size={30} letterSpacing="10%" font="DM Sans" weight={800} color="#57291B">JUNIPER COFFEE</Text>
      <Text name="Headline" w="fill" textAlign="center" size={196} lineHeight="88%" font="Bebas Neue" weight={400} color="#A92B1E">Grand Opening</Text>
    </Frame>
    <Frame name="Opening day" w="fill" h="fill" flex="col" items="center" justify="center" gap={22} p={26}>
      <Frame name="Coffee break?" w="fill" h="hug" flex="row" gap={26} items="center">
        <Rectangle name="Left rule" w="fill" h={3} bg="#A92B1E" />
        <Star name="Left star" points={8} innerRadius={0.5} w={38} h={38} bg="#A92B1E" />
        <Vector name="Cup and saucer" w={132} h={92} bg="#57291B" d="M9 24H104V30H116C140 30 134 62 98 60Q91 72 78 74H36Q9 66 9 24Z M103 38L101 52Q133 43 116 38Z M2 78H129Q122 90 90 90H41Q9 90 2 78Z M40 20C49 13 31 9 45 0C41 11 56 12 40 20Z M62 20C71 13 53 9 67 0C63 11 78 12 62 20Z" fillRule="evenodd" />
        <Star name="Right star" points={8} innerRadius={0.5} w={38} h={38} bg="#A92B1E" />
        <Rectangle name="Right rule" w="fill" h={3} bg="#A92B1E" />
      </Frame>
      <Frame name="Visit" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Date" w="fill" textAlign="center" size={44} font="DM Sans" weight={800} color="#57291B">Saturday, February 6</Text>
        <Text name="Hours and address" w="fill" textAlign="center" size={28} font="DM Sans" weight={600} color="#57291B">8 am to 4 pm · 214 Pine Street, Bend</Text>
      </Frame>
      <Frame name="Special" w="fill" h="hug" flex="col" py={16} px={24} gap={2} rounded={999} bg="#A92B1E">
        <Text name="Offer" w="fill" textAlign="center" size={32} font="DM Sans" weight={700} color="#FFF0CD">$2 cappuccinos until noon</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
